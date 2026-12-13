// Practice mode: the whole game runs in the browser against three bots.
// Rules follow SecretEmpires.sol (buy before moving, salary on passing, rent capped at cash),
// plus raids from the design, which the contract does not have yet.

import { NAMES, PLOTS, PRICE, RAID_FEE, RENT, ROUNDS, SALARY, SEAT_STYLE, SEATS, SLANDER, START_CASH, TOTAL_TURNS, buyable } from '../rules';
import type { Engine, GameEvent, Listener, View } from './types';

const TURN_MS = 60_000;

export class LocalEngine implements Engine {
  readonly kind = 'local' as const;
  readonly canRaid = true;
  private listeners: Listener[] = [];
  private alive = true;
  private turn = 0;
  private started = false;
  private raidUsed = false;
  private pos = Array(SEATS).fill(0);
  private cash = Array(SEATS).fill(START_CASH);
  private owner = Array(PLOTS).fill(-1);
  private vaults = Array(PLOTS).fill(0);
  private traffic = Array(PLOTS).fill(0);
  private deadline: number | null = null;
  private busy = false;

  subscribe(fn: Listener) {
    this.listeners.push(fn);
  }

  dispose() {
    this.alive = false;
    this.listeners = [];
  }

  private async emit(e: GameEvent) {
    for (const fn of this.listeners) await fn(e);
  }

  view(): View {
    const over = this.turn >= TOTAL_TURNS;
    const mine = this.owner.flatMap((o, i) => (o === 0 ? [i] : []));
    return {
      phase: !this.started ? 'lobby' : over ? 'end' : 'playing',
      round: Math.min(ROUNDS, Math.floor(this.turn / SEATS) + 1),
      seat: this.turn % SEATS,
      me: 0,
      seats: SEAT_STYLE.map((s, k) => ({ name: s.name, bot: k > 0 })),
      pos: [...this.pos],
      traffic: [...this.traffic],
      cash: this.cash[0],
      mine,
      vault: Object.fromEntries(mine.map((i) => [i, this.vaults[i]])),
      raidUsed: this.raidUsed,
      deadline: this.deadline,
      canSkip: false,
      final: over ? this.results() : undefined,
    };
  }

  async start() {
    this.started = true;
    this.deadline = Date.now() + TURN_MS;
    await this.emit({ t: 'started' });
    await this.emit({ t: 'feed', text: 'Match started · 4 seats' });
    await this.emit({ t: 'state' });
  }

  async takeTurn(steps: number, buyOffset: number) {
    if (this.busy || this.turn % SEATS !== 0) return;
    this.busy = true;
    try {
      await this.play(0, steps, buyOffset);
      await this.advance();
    } finally {
      this.busy = false;
    }
  }

  async raid(plot: number, accused: number) {
    if (this.busy || this.raidUsed || this.turn % SEATS !== 0) return;
    this.busy = true;
    try {
      await this.doRaid(0, plot, accused);
      this.raidUsed = true;
      await this.emit({ t: 'state' });
    } finally {
      this.busy = false;
    }
  }

  /** Same formula as the contract's computeScore: cash + price and vault of every owned plot. */
  private results() {
    const score = this.cash.map((c, k) => c + this.owner.reduce((sum, o, i) => (o === k ? sum + PRICE[i] + this.vaults[i] : sum), 0));
    return { owner: [...this.owner], score, vault: [...this.vaults], cash: [...this.cash] };
  }

  // ---- rules ----

  private async play(k: number, steps: number, offset: number) {
    const from = this.pos[k];
    let bought = -1;
    let ok = false;
    const cand = buyable(from).find((c) => c.offset === offset);
    if (cand) {
      bought = cand.plot;
      ok = this.owner[bought] === -1 && this.cash[k] >= PRICE[bought];
      if (ok) {
        this.owner[bought] = k;
        this.cash[k] -= PRICE[bought];
      }
    }
    const to = (from + steps) % PLOTS;
    const passed = from + steps >= PLOTS;
    if (passed) this.cash[k] += SALARY;
    this.pos[k] = to;
    this.traffic[to]++;
    await this.emit({ t: 'move', seat: k, from, steps });
    if (passed && k === 0) await this.emit({ t: 'salary', amount: SALARY });

    const o = this.owner[to];
    if (to !== 0 && o >= 0 && o !== k) {
      const due = Math.min(RENT[to], this.cash[k]);
      this.cash[k] -= due;
      this.cash[o] += due;
      this.vaults[to] += due;
      if (k === 0) await this.emit({ t: 'rentPaid', plot: to, amount: due });
      else if (o === 0) await this.emit({ t: 'rentReceived', seat: k, plot: to, amount: due });
    } else if (k === 0 && to !== 0) {
      await this.emit({ t: 'landed', plot: to, own: o === 0 });
    }
    if (k === 0 && bought > 0) await this.emit({ t: 'buy', plot: bought, ok });
    await this.emit({
      t: 'feed',
      text: k === 0 ? `You moved ${steps} to the ${NAMES[to]}` : `${SEAT_STYLE[k].name} moved ${steps} to the ${NAMES[to]} · sealed`,
    });
  }

  private async doRaid(k: number, plot: number, accused: number) {
    this.cash[k] -= Math.min(RAID_FEE, this.cash[k]);
    await this.emit({
      t: 'feed',
      text: `${k === 0 ? 'You raid' : SEAT_STYLE[k].name + ' raids'} the ${NAMES[plot]}, accusing ${accused === 0 ? 'you' : SEAT_STYLE[accused].name}`,
    });
    await this.emit({ t: 'raidStart', seat: k, plot, accused });
    const hit = this.owner[plot] === accused;
    let loot = 0;
    let fine = 0;
    if (hit) {
      // As in the contract: the vault's coins come out of the accused's cash, never below zero.
      loot = Math.min(this.vaults[plot], this.cash[accused]);
      this.cash[accused] -= loot;
      this.owner[plot] = k;
      this.cash[k] += loot;
      this.vaults[plot] = 0;
    } else {
      fine = Math.min(SLANDER, this.cash[k]);
      this.cash[k] -= fine;
      this.cash[accused] += fine;
    }
    await this.emit({ t: 'raidEnd', seat: k, plot, accused, hit, loot, fine });
  }

  private async advance() {
    this.turn++;
    this.raidUsed = false;
    if (this.turn >= TOTAL_TURNS) {
      this.deadline = null;
      await this.emit({ t: 'reveal', ...this.results() });
      await this.emit({ t: 'state' });
      return;
    }
    const seat = this.turn % SEATS;
    this.deadline = Date.now() + (seat === 0 ? TURN_MS : 3500);
    await this.emit({ t: 'state' });
    if (seat !== 0) await this.bot(seat);
  }

  private async bot(k: number) {
    await sleep(700);
    if (!this.alive) return;
    const round = Math.floor(this.turn / SEATS) + 1;
    if (round >= 2 && Math.random() < 0.22) {
      const cand = this.traffic
        .map((t, i) => ({ t, i }))
        .filter(({ i }) => i > 0 && this.owner[i] !== k)
        .sort((a, b) => b.t - a.t)
        .slice(0, 4);
      const p = cand[Math.floor(Math.random() * cand.length)].i;
      const others = [0, 1, 2, 3].filter((x) => x !== k);
      const who = Math.random() < 0.45 ? 0 : others[Math.floor(Math.random() * 3)];
      await this.doRaid(k, p, who);
      await sleep(400);
    }
    const steps = 1 + Math.floor(Math.random() * 3);
    const offset = Math.random() < 0.5 ? 1 + Math.floor(Math.random() * 6) : 0;
    await this.play(k, steps, offset);
    await sleep(350);
    if (this.alive) await this.advance();
  }
}

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, reduce ? 30 : ms));
