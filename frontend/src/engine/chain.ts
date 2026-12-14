// Online mode: every move is a transaction to SecretEmpires; my own numbers are decrypted with
// the Zama relayer (or its mock on a local Hardhat node). Bot seats are moved by the operator's
// bot runner; if a seat sits idle past its deadline, anyone at the table can skip it.

import { BrowserProvider, Contract, type Eip1193Provider, type EventLog, type JsonRpcSigner } from 'ethers';
import { ABI, STATUS } from '../chain/abi';
import { publicDecrypt, sealOffsets, type SealedOffsets, userDecrypt, warmFhe } from '../chain/fhe';
import { NAMES, PLOTS, ROUNDS, SEAT_STYLE, SEATS } from '../rules';
import type { Engine, Final, GameEvent, Listener, Phase, View } from './types';

import { CHAIN_ID, CONTRACT } from '../chain/config';
const POLL_MS = 4000;

declare global {
  interface Window {
    ethereum?: Eip1193Provider & { on?: (e: string, f: (...a: unknown[]) => void) => void };
  }
}

export interface Wallet {
  eth: Eip1193Provider;
  provider: BrowserProvider;
  signer: JsonRpcSigner;
  address: string;
  contract: Contract;
}


/** Connect MetaMask (the default) or another EIP-1193 provider, such as Web3Auth's, and move it to Sepolia. */
export async function connectWallet(given?: Eip1193Provider): Promise<Wallet> {
  const eth = given ?? window.ethereum;
  if (!eth) throw new Error('No browser wallet found. Install MetaMask, or sign in with email.');
  await eth.request({ method: 'eth_requestAccounts' });
  const hex = '0x' + CHAIN_ID.toString(16);
  if (String(await eth.request({ method: 'eth_chainId' })).toLowerCase() !== hex) {
    try {
      await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
    } catch (err) {
      throw new Error(`This wallet is not on Sepolia and could not switch to it (${errText(err)}).`);
    }
  }
  const provider = new BrowserProvider(eth);
  const signer = await provider.getSigner();
  const address = await signer.getAddress();
  return { eth, provider, signer, address, contract: new Contract(CONTRACT, ABI as never, signer) };
}

/**
 * Sepolia's base fee is a fraction of a gwei, but wallets often price gas far above it: MetaMask asked 1.5 gwei,
 * about 1,000 times the market, so one move cost 0.0075 ETH instead of 0.00005. Price every transaction from the
 * latest block instead: twice the base fee plus a small tip, which still gets into the next block.
 */
const TIP = 10_000_000n; // 0.01 gwei
export async function fees(w: Wallet): Promise<{ maxFeePerGas?: bigint; maxPriorityFeePerGas?: bigint }> {
  try {
    const block = await w.provider.getBlock('latest');
    const base = block?.baseFeePerGas;
    if (base == null) return {};
    return { maxPriorityFeePerGas: TIP, maxFeePerGas: base * 2n + TIP };
  } catch {
    return {}; // let the wallet decide
  }
}

export async function createGame(w: Wallet): Promise<string> {
  const tx = await w.contract.createGame(await fees(w));
  const rc = await tx.wait();
  for (const log of rc.logs) {
    try {
      const ev = w.contract.interface.parseLog(log);
      if (ev?.name === 'GameCreated') return ev.args.gameId.toString();
    } catch {
      /* other contract's log */
    }
  }
  return (await w.contract.gameCount()).toString();
}

export async function joinGame(w: Wallet, id: string) {
  await (await w.contract.join(id, await fees(w))).wait();
}

export async function fillWithBots(w: Wallet, id: string) {
  await (await w.contract.fillWithBots(id, await fees(w))).wait();
}

interface Raw {
  status: number;
  creator: string;
  players: string[];
  isBot: boolean[];
  seatsTaken: number;
  pos: number[];
  turn: number;
  deadline: number;
  raidUsed: boolean;
}

export async function readGame(w: Wallet, id: string, blockTag?: number): Promise<Raw> {
  const g = await w.contract.getGame(id, { blockTag });
  return {
    status: Number(g.status),
    creator: g.creator,
    players: [...g.players],
    isBot: [...g.isBot],
    seatsTaken: Number(g.seatsTaken),
    pos: [...g.pos].map(Number),
    turn: Number(g.turn),
    deadline: Number(g.turnDeadline) * 1000,
    raidUsed: g.raidUsed,
  };
}

const short = (a: string) => a.slice(0, 6) + '…' + a.slice(-4);

interface End {
  scored: number;
  revealed: boolean;
  finalized: boolean;
  finalScore: number[];
  finalOwner: number[];
}

/** One public happening, in chain order. */
type Happening =
  | { kind: 'turn'; seat: number; steps: number; skipped: boolean }
  | { kind: 'raid'; raider: number; plot: number; accused: number; hit: string };

export class ChainEngine implements Engine {
  readonly kind = 'chain' as const;
  readonly canRaid: boolean;
  private listeners: Listener[] = [];
  private raw!: Raw;
  private traffic: number[] = Array(PLOTS).fill(0);
  private me = 0;
  private cash: number | null = null;
  private deeds = 0;
  private lastIncome = 0;
  private handles: string[] = [];
  private pendingBuy = -1;
  /** My next move's encrypted buy choices, prepared in the background. */
  private sealed?: Promise<SealedOffsets>;
  private timer = 0;
  private alive = true;
  private ticking = false;
  private lastBlock = 0;
  /** Latest block time in ms: turn deadlines are measured against the chain's clock, not the browser's. */
  private chainNow = 0;
  private end?: End;
  private final?: Final;

  private constructor(private w: Wallet, readonly gameId: string) {
    this.canRaid = Boolean(w.contract.interface.getFunction('raid'));
  }

  static async open(w: Wallet, gameId: string) {
    const e = new ChainEngine(w, gameId);
    e.lastBlock = await e.head();
    e.raw = await readGame(w, gameId, e.lastBlock);
    if (STATUS[e.raw.status] === 'None') throw new Error(`Game ${gameId} does not exist`);
    e.locateMe();
    warmFhe();
    e.prepareSeal();
    e.timer = window.setInterval(() => void e.tick(), POLL_MS);
    void e.tick();
    return e;
  }

  /** Encrypt the next move's choices now, if I have a seat in a game that is still being played. */
  private prepareSeal() {
    const seated = this.raw.players.some((p) => p.toLowerCase() === this.w.address.toLowerCase());
    if (!seated || !['Lobby', 'Playing'].includes(STATUS[this.raw.status])) return;
    const batch = sealOffsets(CONTRACT, this.w.address);
    this.sealed = batch;
    batch.catch((err) => {
      console.warn('pre-encryption failed', err);
      if (this.sealed === batch) this.sealed = undefined;
    });
  }

  subscribe(fn: Listener) {
    this.listeners.push(fn);
  }

  dispose() {
    this.alive = false;
    clearInterval(this.timer);
    this.listeners = [];
  }

  private async emit(e: GameEvent) {
    for (const fn of this.listeners) await fn(e);
  }

  private locateMe() {
    const i = this.raw.players.findIndex((p) => p.toLowerCase() === this.w.address.toLowerCase());
    this.me = Math.max(0, i);
  }

  /** Seat names: me is "You", bots keep their prototype names, other people show an address. */
  private seatName(k: number) {
    if (k === this.me) return 'You';
    if (this.raw.isBot[k]) return SEAT_STYLE[this.local(k)].name;
    const a = this.raw.players[k];
    return a && !/^0x0+$/.test(a) ? short(a) : 'Open seat';
  }

  view(): View {
    const r = this.raw;
    const st = STATUS[r.status];
    const phase: Phase = st === 'Lobby' ? 'lobby' : st === 'Playing' ? 'playing' : this.final ? 'end' : 'scoring';
    const mine: number[] = [];
    for (let i = 1; i < PLOTS; i++) if (this.deeds & (1 << i)) mine.push(i);
    const seat = r.turn % SEATS;
    return {
      phase,
      gameId: this.gameId,
      round: Math.min(ROUNDS, Math.floor(r.turn / SEATS) + 1),
      // Board seats are rotated so that seat 0 (and its colour) is always me.
      seat: this.local(seat),
      me: 0,
      seats: [0, 1, 2, 3].map((k) => {
        const s = this.global(k);
        return { name: this.seatName(s), bot: r.isBot[s], address: r.players[s] };
      }),
      pos: [0, 1, 2, 3].map((k) => r.pos[this.global(k)]),
      traffic: [...this.traffic],
      cash: this.cash,
      mine,
      vault: null,
      raidUsed: r.raidUsed,
      deadline: st === 'Playing' ? r.deadline : null,
      canSkip: st === 'Playing' && seat !== this.me && this.chainNow > r.deadline,
      ending: this.end && { scored: this.end.scored, revealed: this.end.revealed },
      final: this.final,
    };
  }

  /** On-chain seat → board seat (0 = me). */
  private local(s: number) {
    return (s - this.me + SEATS) % SEATS;
  }
  private global(k: number) {
    return (k + this.me) % SEATS;
  }

  // ---- actions ----

  async takeTurn(steps: number, buyOffset: number) {
    const from = this.raw.pos[this.me];
    this.pendingBuy = buyOffset ? (from + buyOffset) % PLOTS : -1;
    // Usually ready already; if not, this waits for the encryption that is under way.
    if (!this.sealed) this.prepareSeal();
    const batch = this.sealed;
    this.sealed = undefined; // a batch serves one move only
    try {
      if (!batch) throw new Error('Could not start encrypting your move.');
      await this.emit({ t: 'feed', text: 'Sealing your move…' });
      const { handles, proof } = await batch;
      await this.emit({ t: 'feed', text: 'Confirm the transaction in your wallet' });
      const tx = await this.w.contract.takeTurn(this.gameId, steps, handles.get(buyOffset)!, proof, await fees(this.w));
      await this.emit({ t: 'feed', text: 'Sealed move sent · waiting for the block' });
      await tx.wait();
      await this.tick(true);
    } catch (err) {
      this.pendingBuy = -1;
      await this.emit({ t: 'error', text: errText(err) });
      await this.emit({ t: 'state' });
    } finally {
      this.prepareSeal();
    }
  }

  /** Raids happen before moving. The verdict arrives through the Raid log, like anyone else's raid. */
  async raid(plot: number, accused: number) {
    try {
      const tx = await this.w.contract.raid(this.gameId, plot, this.global(accused), await fees(this.w));
      await tx.wait();
      await this.tick(true);
    } catch (err) {
      await this.emit({ t: 'error', text: errText(err) });
    }
  }

  async skip() {
    await (await this.w.contract.skipTurn(this.gameId, await fees(this.w))).wait();
    await this.tick(true);
  }

  /**
   * Finish the game: score each remaining seat, reveal, then finalize with the public decryption and its proof.
   * Anyone may run each step, so another player may get there first: re-read before every step and skip what is done.
   */
  async settle() {
    const c = this.w.contract;
    // With bots at the table the operator also finishes the game. Sending the same step in the same block makes
    // one of the two revert, so give the operator the first go and step in only once it has stalled.
    if (this.raw.isBot.some(Boolean)) {
      await this.emit({ t: 'feed', text: 'The table’s operator is revealing the map…' });
      const stall = 36_000;
      let last = JSON.stringify(await this.readEnd());
      let since = Date.now();
      while (Date.now() - since < stall) {
        await new Promise((r) => setTimeout(r, 4000));
        const end = await this.readEnd();
        if (end.finalized) return this.tick(true);
        const now = JSON.stringify(end);
        if (now !== last) {
          last = now;
          since = Date.now();
          await this.emit({ t: 'feed', text: end.revealed ? 'Checking Zama’s decryption proof…' : `Scores sealed: ${popcount(end.scored)} of 4` });
        }
      }
      await this.emit({ t: 'feed', text: 'The operator is quiet, so your wallet finishes the reveal' });
    }
    // Highest seat first: anyone else finishing the game (the operator) goes lowest first, so we rarely collide.
    for (let s = SEATS - 1; s >= 0; s--) {
      if ((await this.readEnd()).scored & (1 << s)) continue;
      await this.emit({ t: 'feed', text: `Sealing score ${s + 1} of 4…` });
      await raced(async () => (await c.computeScore(this.gameId, s, await fees(this.w))).wait(), 'AlreadyScored');
    }
    if (!(await this.readEnd()).revealed) {
      await this.emit({ t: 'feed', text: 'Opening the scores and deeds…' });
      await raced(async () => (await c.reveal(this.gameId, await fees(this.w))).wait(), 'AlreadyFinalized');
    }
    if (!(await this.readEnd()).finalized) {
      await this.emit({ t: 'feed', text: 'Decrypting with Zama’s proof…' });
      const handles = [...(await c.getRevealHandles(this.gameId))] as string[];
      const { abi, proof } = await retry(() => publicDecrypt(this.w.eth, handles));
      await raced(async () => (await c.finalize(this.gameId, abi, proof, await fees(this.w))).wait(), 'AlreadyFinalized');
    }
    await this.tick(true);
  }

  // ---- polling ----

  /** The node's current block. ethers caches getBlockNumber, which can predate a transaction we just sent. */
  private async head() {
    return Number(await this.w.provider.send('eth_blockNumber', []));
  }

  private async readEnd(blockTag?: number): Promise<End> {
    const e = await this.w.contract.getEnd(this.gameId, { blockTag });
    return {
      scored: Number(e.scored),
      revealed: e.revealed,
      finalized: e.finalized,
      finalScore: [...e.finalScore].map(Number),
      finalOwner: [...e.finalOwner].map(Number),
    };
  }

  /** `force` waits for a poll already running, so an action's result is on screen when it returns. */
  private async tick(force = false) {
    while (force && this.ticking && this.alive) await new Promise((r) => setTimeout(r, 100));
    if (this.ticking || !this.alive) return;
    this.ticking = true;
    try {
      // Read everything at one block so the logs and the state agree.
      const head = await this.head();
      // A load-balanced RPC can answer from a node that is a block behind: wait for the next poll.
      if (head < this.lastBlock) return;
      const [next, block] = await Promise.all([readGame(this.w, this.gameId, head), this.w.provider.getBlock(head)]);
      if (!this.alive) return;
      this.chainNow = Number(block?.timestamp ?? 0) * 1000;
      const before = this.raw;
      this.raw = { ...next, pos: before.pos };
      this.locateMe();
      if (STATUS[before.status] === 'Lobby' && STATUS[next.status] !== 'Lobby') {
        await this.emit({ t: 'started' });
        await this.emit({ t: 'feed', text: `Game ${this.gameId} started · 4 seats` });
      }
      if (head > this.lastBlock) await this.replay(before, next, head);
      this.raw = next;
      if (STATUS[next.status] !== 'Lobby') {
        this.traffic = [...(await this.w.contract.getTraffic(this.gameId, { blockTag: head }))].map(Number);
        let myTurnPassed = false;
        for (let t = before.turn; t < next.turn; t++) if (t % SEATS === this.me) myTurnPassed = true;
        await this.refreshSecrets(myTurnPassed, head);
      }
      if (['Scoring', 'Finished'].includes(STATUS[next.status]) && !this.final) await this.checkEnd(head);
      await this.emit({ t: 'state' });
    } catch (err) {
      console.warn('poll failed', err);
    } finally {
      this.ticking = false;
    }
  }

  /** Animate every public happening since the last poll, from the TurnTaken, TurnSkipped and Raid logs. */
  private async replay(before: Raw, next: Raw, head: number) {
    let happenings: Happening[];
    try {
      happenings = await this.logs(this.lastBlock + 1, head);
    } catch {
      // Some RPCs refuse log queries: fall back to position changes (raids are then not animated).
      happenings = [];
      for (let t = before.turn; t < next.turn; t++) {
        const s = t % SEATS;
        happenings.push({ kind: 'turn', seat: s, steps: (next.pos[s] - before.pos[s] + PLOTS) % PLOTS, skipped: false });
      }
    }
    this.lastBlock = head;
    const pos = [...before.pos];
    for (const h of happenings) {
      if (h.kind === 'raid') {
        await this.replayRaid(h);
        continue;
      }
      const from = pos[h.seat];
      pos[h.seat] = (from + h.steps) % PLOTS;
      this.raw = { ...this.raw, pos: [...pos] };
      const k = this.local(h.seat);
      await this.emit({ t: 'move', seat: k, from, steps: h.steps });
      const who = k === 0 ? 'You' : this.seatName(h.seat);
      await this.emit({
        t: 'feed',
        text: h.skipped
          ? `${who} ran out of time · walked 1 to the ${NAMES[pos[h.seat]]}`
          : `${who} moved ${h.steps} to the ${NAMES[pos[h.seat]]}${k ? ' · sealed' : ''}`,
      });
    }
  }

  private async logs(from: number, to: number): Promise<Happening[]> {
    const c = this.w.contract;
    const [turns, skips, raids] = await Promise.all([
      c.queryFilter(c.filters.TurnTaken(this.gameId), from, to),
      c.queryFilter(c.filters.TurnSkipped(this.gameId), from, to),
      c.queryFilter(c.filters.Raid(this.gameId), from, to),
    ]);
    // skipTurn emits TurnSkipped then TurnTaken in the same transaction.
    const skipped = new Set(skips.map((l) => l.transactionHash));
    const order = (l: EventLog) => l.blockNumber * 1e6 + l.index;
    return [...(turns as EventLog[]), ...(raids as EventLog[])]
      .sort((a, b) => order(a) - order(b))
      .map((l): Happening =>
        l.eventName === 'Raid'
          ? { kind: 'raid', raider: Number(l.args.raider), plot: Number(l.args.plot), accused: Number(l.args.accused), hit: l.args.hit }
          : { kind: 'turn', seat: Number(l.args.seat), steps: Number(l.args.steps), skipped: skipped.has(l.transactionHash) },
      );
  }

  /** The contract makes only the yes/no verdict public; loot and fines stay inside the sealed balances. */
  private async replayRaid(h: Extract<Happening, { kind: 'raid' }>) {
    const seat = this.local(h.raider);
    const accused = this.local(h.accused);
    const who = seat === 0 ? 'You raid' : this.seatName(h.raider) + ' raids';
    await this.emit({ t: 'feed', text: `${who} the ${NAMES[h.plot]}, accusing ${accused === 0 ? 'you' : this.seatName(h.accused)}` });
    await this.emit({ t: 'raidStart', seat, plot: h.plot, accused });
    let hit: boolean;
    try {
      const { values } = await retry(() => publicDecrypt(this.w.eth, [h.hit]));
      hit = values[h.hit.toLowerCase()] === true;
    } catch (err) {
      console.warn('raid verdict unavailable', err);
      await this.emit({ t: 'feed', text: `The verdict on the ${NAMES[h.plot]} could not be decrypted yet` });
      return;
    }
    await this.emit({ t: 'raidEnd', seat, plot: h.plot, accused, hit, loot: null, fine: null });
  }

  /** Decrypt my balance, deeds and receipts whenever their handles change. */
  private async refreshSecrets(afterMyTurn: boolean, blockTag: number) {
    const h = (await this.w.contract.getSeatHandles(this.gameId, this.me, { blockTag })).map((x: string) => x.toLowerCase()) as string[];
    if (h.join() === this.handles.join()) return;
    this.handles = h;
    const [bal, deeds, lastRent, lastIncome, lastBuyOk] = h;
    let v: Record<string, bigint | boolean>;
    try {
      v = await userDecrypt(this.w.eth, this.w.signer, CONTRACT, h);
    } catch (err) {
      await this.emit({ t: 'error', text: 'Could not decrypt your numbers: ' + errText(err) });
      this.handles = [];
      return;
    }
    const prevCash = this.cash;
    this.cash = v[bal] !== undefined ? Number(v[bal]) : this.cash;
    this.deeds = v[deeds] !== undefined ? Number(v[deeds]) : this.deeds;
    const income = v[lastIncome] !== undefined ? Number(v[lastIncome]) : 0;
    if (afterMyTurn) {
      const rent = v[lastRent] !== undefined ? Number(v[lastRent]) : 0;
      const plot = this.raw.pos[this.me];
      if (rent > 0) await this.emit({ t: 'rentPaid', plot, amount: rent });
      else if (plot) await this.emit({ t: 'landed', plot, own: Boolean(this.deeds & (1 << plot)) });
      if (this.pendingBuy > 0) await this.emit({ t: 'buy', plot: this.pendingBuy, ok: v[lastBuyOk] === true });
      this.pendingBuy = -1;
      this.lastIncome = 0;
    } else if (income > this.lastIncome && prevCash !== null) {
      // lastIncome accumulates rent paid to me since my last turn; it doesn't say which plot.
      await this.emit({ t: 'rentReceived', seat: -1, plot: -1, amount: income - this.lastIncome });
      this.lastIncome = income;
    }
  }

  /** After round 6: track the reveal, and show the result once `finalize` has checked the proof on chain. */
  private async checkEnd(blockTag: number) {
    this.end = await this.readEnd(blockTag);
    if (!this.end.finalized) return;
    // Contract order is by on-chain seat; owners are 0 = nobody, else seat + 1.
    const owner = this.end.finalOwner.map((o) => (o === 0 ? -1 : this.local(o - 1)));
    const score = [0, 1, 2, 3].map((k) => this.end!.finalScore[this.global(k)]);
    this.final = { owner, score };
    await this.emit({ t: 'reveal', owner, score });
  }
}

/** Run a step another player may already have done; their success counts as ours. */
const popcount = (n: number) => [0, 1, 2, 3].filter((i) => (n >> i) & 1).length;

async function raced(step: () => Promise<unknown>, doneError: string) {
  try {
    await step();
  } catch (err) {
    if (!errText(err).includes(doneError) && (err as { revert?: { name?: string } })?.revert?.name !== doneError) throw err;
  }
}

/** Public decryptions can lag the transaction by a few seconds while the network processes it. */
async function retry<T>(fn: () => Promise<T>, tries = 6, wait = 2000): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

function errText(err: unknown): string {
  const e = err as { shortMessage?: string; reason?: string; message?: string; code?: string; revert?: { name?: string } };
  if (e?.code === 'ACTION_REJECTED') return 'You rejected the request in your wallet.';
  if (e?.revert?.name) return FRIENDLY[e.revert.name] ?? e.revert.name;
  return e?.reason ?? e?.shortMessage ?? e?.message ?? String(err);
}

/** Contract errors, in words a player understands. */
const FRIENDLY: Record<string, string> = {
  NotYourTurn: 'It is not your turn.',
  RaidUsed: 'You already raided this turn.',
  BadRaid: 'That raid is not allowed.',
  TooEarly: 'That seat still has time left.',
  GameFull: 'This table is full.',
  AlreadyJoined: 'You are already at this table.',
  NotCreator: 'Only the table’s creator can start with bots.',
  BadStatus: 'The game is not at that stage.',
  NotReady: 'The scores are not all sealed yet.',
};
