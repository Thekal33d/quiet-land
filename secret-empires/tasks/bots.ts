import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { task, types } from "hardhat/config";
import type { HardhatRuntimeEnvironment } from "hardhat/types";

/**
 * Bot runner: plays every bot seat of every SecretEmpires game.
 *
 *   npx hardhat bots --network localhost
 *   npx hardhat bots --network sepolia --address 0x…
 *
 * It signs as the contract's `botOperator`, which must be one of this network's accounts
 * (on Sepolia, the PRIVATE_KEY Hardhat var). Keys are never printed.
 * `botTurn` picks the steps and the secret buy on chain; the runner only decides when to move
 * and, sometimes, which plot to raid before moving. It also skips people who have gone idle
 * past their deadline, and when a game ends it scores every seat, reveals, and submits the
 * public decryption with its proof to `finalize`.
 *
 * Public RPCs are load-balanced, so a read right after a confirmed transaction can come from a
 * node one block behind. After every transaction the runner waits until the change is visible.
 */

const STATUS = ["None", "Lobby", "Playing", "Scoring", "Finished"] as const;
const SEATS = 4;

export interface BotOptions {
  /** Chance a bot raids before moving, from round 2 on. */
  raidChance: number;
  /** Pause before a bot acts, so its turn reads like a person's. */
  delayMs: number;
  random?: () => number;
  log?: (line: string) => void;
  /** Skip a person's turn once the chain time passes their deadline by this many seconds. Off when undefined. */
  skipGraceSec?: number;
  /** Chain time in seconds (latest block). Needed for skipping. */
  now?: () => Promise<number>;
  /** Public decryption with proof (the relayer SDK's publicDecrypt). When set, the runner finishes ended games. */
  publicDecrypt?: (handles: string[]) => Promise<{ abiEncodedClearValues: string; decryptionProof: string }>;
  /** Pause between reads while waiting for a transaction's effect to show. */
  settleMs?: number;
  /**
   * Furthest progress seen per game. A load-balanced RPC can answer one read from a fresh node and
   * the next from a node a block behind; a read showing less progress than this is stale and is ignored.
   */
  seen?: Map<bigint, Progress>;
}

export interface Progress {
  turn: number;
  scored: number;
  revealed: boolean;
}

/** The slice of the contract the runner uses (a typechain instance or a plain ethers Contract). */
type Sent = Promise<{ wait(): Promise<unknown> }>;
export interface BotContract {
  getGame(
    id: bigint,
  ): Promise<{ status: bigint; isBot: boolean[]; turn: bigint; raidUsed: boolean; turnDeadline: bigint }>;
  getTraffic(id: bigint): Promise<bigint[]>;
  getEnd(id: bigint): Promise<{ scored: bigint; revealed: boolean; finalized: boolean }>;
  getRevealHandles(id: bigint): Promise<string[]>;
  raid(id: bigint, plot: number, accused: number): Sent;
  botTurn(id: bigint): Sent;
  skipTurn(id: bigint): Sent;
  computeScore(id: bigint, seat: number): Sent;
  reveal(id: bigint): Sent;
  finalize(id: bigint, abiEncodedClearValues: string, decryptionProof: string): Sent;
}

/** Poll `read` until `ok` holds: a load-balanced RPC may lag one block behind the confirmed tx. */
async function settle<T>(read: () => Promise<T>, ok: (v: T) => boolean, ms: number, what: string): Promise<T> {
  for (let i = 0; i < 60; i++) {
    const v = await read();
    if (ok(v)) return v;
    await new Promise((r) => setTimeout(r, ms));
  }
  throw new Error(`timed out waiting for ${what}`);
}

export type StepResult = "moved" | "waiting" | "done";

/**
 * Play the current turn of one game if it belongs to a bot.
 * Returns "done" once the game has left Playing, "waiting" when a person is to move.
 */
export async function botStep(c: BotContract, gameId: bigint, opts: BotOptions): Promise<StepResult> {
  const random = opts.random ?? Math.random;
  const log = opts.log ?? (() => {});
  const ms = opts.settleMs ?? 2000;
  const seen = opts.seen ?? new Map<bigint, Progress>();
  const p = seen.get(gameId) ?? { turn: 0, scored: 0, revealed: false };
  seen.set(gameId, p);
  const g = await c.getGame(gameId);
  if (Number(g.turn) < p.turn) return "waiting"; // stale node
  p.turn = Number(g.turn);
  const status = STATUS[Number(g.status)];
  if (status === "Lobby") return "waiting";
  if (status === "Scoring") return opts.publicDecrypt ? finishStep(c, gameId, opts, p) : "done";
  if (status !== "Playing") return "done";
  const turn = Number(g.turn);
  const seat = turn % SEATS;
  const turnPassed = async () => {
    await settle(() => c.getGame(gameId), (x) => Number(x.turn) > turn || Number(x.status) !== 2, ms, `turn ${turn + 1}`);
    p.turn = Math.max(p.turn, turn + 1);
  };

  if (!g.isBot[seat]) {
    if (opts.skipGraceSec === undefined || !opts.now) return "waiting";
    if ((await opts.now()) <= Number(g.turnDeadline) + opts.skipGraceSec) return "waiting";
    try {
      await (await c.skipTurn(gameId)).wait();
      await turnPassed();
      log(`game ${gameId} · seat ${seat} was idle past the deadline: skipped`);
      return "moved";
    } catch (err) {
      log(`game ${gameId} · skip seat ${seat}: ${reason(err)}`);
      return "waiting";
    }
  }

  if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs * (0.6 + random() * 0.8)));
  const round = Math.floor(turn / SEATS) + 1;
  try {
    if (round >= 2 && !g.raidUsed && random() < opts.raidChance) {
      // Busy plots earn the most rent, so suspect them. Owners are sealed: the accusation is a guess.
      const traffic = (await c.getTraffic(gameId)).map(Number);
      const busy = traffic
        .map((t, plot) => ({ t, plot }))
        .filter(({ plot }) => plot > 0)
        .sort((a, b) => b.t - a.t)
        .slice(0, 4);
      const plot = busy[Math.floor(random() * busy.length)].plot;
      const others = [0, 1, 2, 3].filter((s) => s !== seat);
      const accused = others[Math.floor(random() * others.length)];
      await (await c.raid(gameId, plot, accused)).wait();
      await settle(() => c.getGame(gameId), (x) => x.raidUsed || Number(x.turn) > turn, ms, "raid");
      log(`game ${gameId} · seat ${seat} raided plot ${plot}, accusing seat ${accused}`);
    }
    await (await c.botTurn(gameId)).wait();
    await turnPassed();
    log(`game ${gameId} · seat ${seat} moved (turn ${turn + 1} of ${SEATS * 6})`);
    return "moved";
  } catch (err) {
    // Usually a race: someone skipped this seat after its deadline, so the turn moved on without us.
    log(`game ${gameId} · seat ${seat}: ${reason(err)}`);
    return "waiting";
  }
}

/** One step of the ending: score the next seat, or reveal, or finalize with the public decryption proof. */
async function finishStep(c: BotContract, gameId: bigint, opts: BotOptions, p: Progress): Promise<StepResult> {
  const log = opts.log ?? (() => {});
  const ms = opts.settleMs ?? 2000;
  const end = await c.getEnd(gameId);
  if ((Number(end.scored) & p.scored) !== p.scored || (p.revealed && !end.revealed)) return "waiting"; // stale node
  p.scored = Number(end.scored);
  p.revealed = end.revealed;
  try {
    for (let s = 0; s < SEATS; s++) {
      if ((Number(end.scored) >> s) & 1) continue;
      await (await c.computeScore(gameId, s)).wait();
      await settle(() => c.getEnd(gameId), (e) => ((Number(e.scored) >> s) & 1) === 1, ms, `score ${s}`);
      p.scored |= 1 << s;
      log(`game ${gameId} · scored seat ${s}`);
      return "moved";
    }
    if (!end.revealed) {
      await (await c.reveal(gameId)).wait();
      await settle(() => c.getEnd(gameId), (e) => e.revealed, ms, "reveal");
      p.revealed = true;
      log(`game ${gameId} · revealed scores and owners`);
      return "moved";
    }
    if (!end.finalized) {
      const handles = [...(await c.getRevealHandles(gameId))];
      const res = await opts.publicDecrypt!(handles);
      await (await c.finalize(gameId, res.abiEncodedClearValues, res.decryptionProof)).wait();
      await settle(() => c.getEnd(gameId), (e) => e.finalized, ms, "finalize");
      log(`game ${gameId} · finalized: reveal verified on chain`);
      return "moved";
    }
    return "done";
  } catch (err) {
    // Usually someone else ran the same step first; the next pass reads the new state.
    log(`game ${gameId} · ending: ${reason(err)}`);
    return "waiting";
  }
}

function reason(err: unknown) {
  const e = err as { revert?: { name?: string }; shortMessage?: string; message?: string };
  return e.revert?.name ?? e.shortMessage ?? e.message ?? String(err);
}

async function operatorSigner(hre: HardhatRuntimeEnvironment, operator: string): Promise<HardhatEthersSigner> {
  const signers = await hre.ethers.getSigners();
  const signer = signers.find((s) => s.address.toLowerCase() === operator.toLowerCase());
  if (!signer) {
    throw new Error(
      `The contract's bot operator ${operator} is not one of this network's accounts. ` +
        `Set the PRIVATE_KEY Hardhat var to the operator's key (npx hardhat vars set PRIVATE_KEY, or the HARDHAT_VAR_PRIVATE_KEY environment variable).`,
    );
  }
  return signer;
}

task("bots", "Plays the bot seats of every SecretEmpires game")
  .addOptionalParam("address", "SecretEmpires address (default: this network's deployment)")
  .addOptionalParam("game", "Only play this game id", undefined, types.int)
  .addOptionalParam("delay", "Average pause before a bot acts, in ms", 2500, types.int)
  .addOptionalParam("raid", "Chance a bot raids before moving (rounds 2+)", 0.2, types.float)
  .addOptionalParam("poll", "Seconds between checks", 3, types.int)
  .addOptionalParam("skip", "Skip a person this many seconds after their deadline (-1 = never)", 15, types.int)
  .addFlag("noFinish", "Don't score, reveal and finalize ended games")
  .addFlag("once", "Play every pending bot turn, then exit")
  .setAction(async (args, hre) => {
    const address: string = args.address ?? (await hre.deployments.get("SecretEmpires")).address;
    const reader = await hre.ethers.getContractAt("SecretEmpires", address);
    const operator = await reader.botOperator();
    const signer = await operatorSigner(hre, operator);
    const c = reader.connect(signer) as unknown as BotContract & { gameCount(): Promise<bigint> };
    const log = (line: string) => console.log(`${new Date().toISOString().slice(11, 19)}  ${line}`);
    if (!args.noFinish) await hre.fhevm.initializeCLIApi();
    const opts: BotOptions = {
      raidChance: args.raid,
      delayMs: args.once ? 0 : args.delay,
      log,
      skipGraceSec: args.skip >= 0 ? args.skip : undefined,
      now: async () => Number((await hre.ethers.provider.getBlock("latest"))!.timestamp),
      publicDecrypt: args.noFinish ? undefined : (h) => hre.fhevm.publicDecrypt(h),
      settleMs: hre.network.name === "hardhat" ? 0 : 2000,
      seen: new Map(),
    };
    log(`Bot runner for ${address} on ${hre.network.name}, signing as operator ${operator}`);

    const done = new Set<bigint>();
    for (;;) {
      const ids =
        args.game !== undefined
          ? [BigInt(args.game)]
          : Array.from({ length: Number(await c.gameCount()) }, (_, i) => BigInt(i + 1));
      let moved = false;
      for (const id of ids) {
        if (done.has(id)) continue;
        // Keep playing a game while it is a bot's turn: consecutive bot seats move back to back.
        for (;;) {
          let r: StepResult;
          try {
            r = await botStep(c, id, opts);
          } catch (err) {
            // e.g. the RPC timed out: keep the runner alive and try again on the next pass.
            log(`game ${id}: ${reason(err)}`);
            break;
          }
          if (r === "done") done.add(id);
          if (r !== "moved") break;
          moved = true;
        }
      }
      if (args.once && !moved) return;
      if (!args.once) await new Promise((r) => setTimeout(r, args.poll * 1000));
    }
  });
