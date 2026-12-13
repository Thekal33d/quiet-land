// Plays one real Secret Empires game on Sepolia and records gas and HCU for every transaction.
// Seat 0 is the deployer playing as a person (one secret buy, one raid); seats 1-3 are bots
// played by the same key acting as bot operator. Resumable: re-run it and it continues the game.
//
//   npx hardhat run scripts/sepolia-game.ts --network sepolia
//
// Output: scripts/out/sepolia-game.json
import fs from "fs";
import path from "path";
import { deployments, ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { ContractTransactionResponse, TransactionReceipt } from "ethers";
import type { SecretEmpires } from "../types";

const OUT = path.join(__dirname, "out", "sepolia-game.json");

// Seat 0's moves by round: [steps, buy offset]. Offset 0 = no buy.
const HUMAN = [
  [2, 3], // buy the plot 3 ahead of Town Square (Market, 180)
  [3, 0],
  [1, 2],
  [3, 0],
  [2, 0],
  [3, 0],
];
const RAID_ROUND = 2; // seat 0 raids before moving in this round

type Tx = { label: string; hash: string; gas: string; hcu?: number; depth?: number; ms: number };
type Out = { contract: string; gameId?: string; txs: Tx[]; notes: Record<string, unknown> };

const log = (s: string) => console.log(`${new Date().toISOString().slice(11, 19)}  ${s}`);

async function main() {
  await fhevm.initializeCLIApi();
  const [me] = await ethers.getSigners();
  const address = (await deployments.get("SecretEmpires")).address;
  const c = (await ethers.getContractAt("SecretEmpires", address, me)) as unknown as SecretEmpires;

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const out: Out = fs.existsSync(OUT)
    ? JSON.parse(fs.readFileSync(OUT, "utf8"))
    : { contract: address, txs: [], notes: {} };
  const save = () => fs.writeFileSync(OUT, JSON.stringify(out, null, 2));

  async function retry<T>(f: () => Promise<T>, tries = 8): Promise<T> {
    for (let i = 1; ; i++) {
      try {
        return await f();
      } catch (e) {
        if (i >= tries) throw e;
        log(`retry ${i}: ${(e as Error).message.slice(0, 90)}`);
        await new Promise((r) => setTimeout(r, 3000 * i));
      }
    }
  }

  // `p` is a thunk so a refused gas estimate (from a node a block behind) can be retried before anything is sent.
  async function send(label: string, p: () => Promise<ContractTransactionResponse>): Promise<TransactionReceipt> {
    const t0 = Date.now();
    const tx = await retry(p, 6);
    const r = (await tx.wait())!;
    const rec: Tx = { label, hash: r.hash, gas: r.gasUsed.toString(), ms: Date.now() - t0 };
    try {
      const h = fhevm.computeTransactionHCU(r);
      rec.hcu = h.globalHCU;
      rec.depth = h.maxHCUDepth;
    } catch {
      // no FHE operations in this transaction
    }
    out.txs.push(rec);
    save();
    log(`${label}: gas ${rec.gas}${rec.hcu !== undefined ? `, HCU ${rec.hcu}, depth ${rec.depth}` : ""}  ${r.hash}`);
    return r;
  }

  // Public RPCs are load-balanced: a read right after a confirmed tx can hit a node a block behind.
  // After each tx, poll until the change is visible before deciding the next action.
  async function until<T>(what: string, read: () => Promise<T>, ok: (v: T) => boolean): Promise<T> {
    for (let i = 0; i < 60; i++) {
      const v = await read();
      if (ok(v)) return v;
      await new Promise((r) => setTimeout(r, 2000));
    }
    throw new Error(`timed out waiting for ${what}`);
  }

  // 1. Game
  if (!out.gameId) {
    await send("createGame", () => c.createGame());
    const id = await c.gameCount();
    out.gameId = id.toString();
    save();
    await send("fillWithBots", () => c.fillWithBots(id));
  }
  const id = BigInt(out.gameId);
  await until("game start", () => c.getGame(id), (g) => Number(g.status) >= 2);
  log(`game ${id} on ${address}`);

  // 2. Turns
  for (;;) {
    const g = await c.getGame(id);
    if (Number(g.status) >= 3) break;
    const turn = Number(g.turn);
    const seat = turn % 4;
    const round = Math.floor(turn / 4);
    if (seat === 0) {
      if (round === RAID_ROUND && !g.raidUsed) {
        // Accuse seat 1 of owning the busiest plot that isn't ours.
        const traffic = (await c.getTraffic(id)).map(Number);
        let plot = 1;
        for (let i = 1; i < 16; i++) if (i !== 3 && traffic[i] > traffic[plot]) plot = i;
        const r = await send(`raid plot ${plot} accuse seat 1`, () => c.raid(id, plot, 1));
        await until("raid visible", () => c.getGame(id), (x) => x.raidUsed);
        const ev = r.logs.map((l) => c.interface.parseLog(l)).find((e) => e?.name === "Raid")!;
        const t0 = Date.now();
        const hit = await retry(() => fhevm.publicDecryptEbool(ev.args.hit));
        out.notes.raid = { plot, accused: 1, hit, publicDecryptMs: Date.now() - t0 };
        save();
        log(`raid result (public decrypt, ${Date.now() - t0} ms): ${hit ? "HIT" : "MISS"}`);
      }
      const [steps, offset] = HUMAN[round];
      const t0 = Date.now();
      const enc = await fhevm.createEncryptedInput(address, me.address).add8(offset).encrypt();
      const encryptMs = Date.now() - t0;
      await send(`takeTurn seat 0 round ${round + 1} (steps ${steps})`, () => c.takeTurn(id, steps, enc.handles[0], enc.inputProof));
      await until(`turn ${turn + 1}`, () => c.getGame(id), (x) => Number(x.turn) > turn);
      if (round === 0 && !out.notes.firstReceipt) {
        // Private receipt: only seat 0 can decrypt these.
        const h = await c.getSeatHandles(id, 0);
        const t1 = Date.now();
        // The relayer checks the ACL through the RPC too, so retry while it catches up.
        const bal = await retry(() => fhevm.userDecryptEuint(FhevmType.euint64, h.balance, address, me));
        const ok = await retry(() => fhevm.userDecryptEbool(h.lastBuyOk, address, me));
        out.notes.firstReceipt = { balance: bal.toString(), buyOk: ok, encryptMs, userDecryptMs: Date.now() - t1 };
        save();
        log(`private receipt: balance ${bal}, bought ${ok} (encrypt ${encryptMs} ms, decrypt ${Date.now() - t1} ms)`);
      }
    } else {
      await send(`botTurn seat ${seat} round ${round + 1}`, () => c.botTurn(id));
    }
    await until(`turn ${turn + 1}`, () => c.getGame(id), (x) => Number(x.turn) > turn || Number(x.status) >= 3);
  }

  // 3. Ending
  await until("scoring", () => c.getGame(id), (x) => Number(x.status) >= 3);
  let end = await c.getEnd(id);
  for (let s = 0; s < 4; s++) {
    if ((Number(end.scored) >> s) & 1) continue;
    await send(`computeScore seat ${s}`, () => c.computeScore(id, s));
    await until(`score ${s}`, () => c.getEnd(id), (e) => ((Number(e.scored) >> s) & 1) === 1);
  }
  end = await c.getEnd(id);
  if (!end.revealed) {
    await send("reveal", () => c.reveal(id));
    await until("reveal", () => c.getEnd(id), (e) => e.revealed);
  }
  if (!end.finalized) {
    const handles = [...(await c.getRevealHandles(id))];
    const t0 = Date.now();
    const res = await retry(() => fhevm.publicDecrypt(handles));
    out.notes.revealPublicDecryptMs = Date.now() - t0;
    await send("finalize", () => c.finalize(id, res.abiEncodedClearValues, res.decryptionProof));
  }
  end = await until("finalize", () => c.getEnd(id), (e) => e.finalized);
  out.notes.final = {
    winner: Number(end.winner),
    scores: end.finalScore.map(String),
    owners: end.finalOwner.map(Number),
  };
  save();
  log(`finalized: winner seat ${end.winner}, scores ${end.finalScore.join(", ")}`);
  log(`owners: ${end.finalOwner.join(",")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
