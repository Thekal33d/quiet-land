// The contract between the UI and a game backend (in-browser bots or the SecretEmpires contract).
// `loot` / `fine` are null when the amount is sealed (on chain only the raid verdict is public).

export type Phase = 'lobby' | 'playing' | 'scoring' | 'end';

export interface Seat {
  name: string;
  bot: boolean;
  address?: string;
}

/** Everything the local player is allowed to know. */
export interface View {
  phase: Phase;
  gameId?: string;
  round: number; // 1..ROUNDS
  seat: number; // whose turn it is
  me: number; // my seat
  seats: Seat[];
  pos: number[];
  traffic: number[];
  /** My cash. null while it is still being decrypted. */
  cash: number | null;
  /** Plots I own. */
  mine: number[];
  /** Vault totals I can see (local mode only; on chain vaults stay sealed). */
  vault: Record<number, number> | null;
  raidUsed: boolean;
  /** When the current turn expires, ms since epoch. */
  deadline: number | null;
  /** On chain: the current seat ran out of time, so anyone may skip it. */
  canSkip: boolean;
  /** On chain, after round 6: how far the end-of-game reveal has got. */
  ending?: { scored: number; revealed: boolean };
  /** Filled in once the map is revealed. */
  final?: Final;
}

/**
 * End-of-game result, by board seat. `score` = cash + price and vault of every owned plot.
 * On chain only scores and owners are revealed; vaults and cash stay sealed.
 */
export interface Final {
  owner: number[];
  score: number[];
  vault?: number[];
  cash?: number[];
}

export type GameEvent =
  | { t: 'started' }
  | { t: 'move'; seat: number; from: number; steps: number }
  | { t: 'salary'; amount: number }
  | { t: 'rentPaid'; plot: number; amount: number }
  | { t: 'rentReceived'; seat: number; plot: number; amount: number }
  | { t: 'landed'; plot: number; own: boolean }
  | { t: 'buy'; plot: number; ok: boolean }
  | { t: 'raidStart'; seat: number; plot: number; accused: number }
  | { t: 'raidEnd'; seat: number; plot: number; accused: number; hit: boolean; loot: number | null; fine: number | null }
  | { t: 'feed'; text: string }
  | ({ t: 'reveal' } & Final)
  | { t: 'error'; text: string }
  | { t: 'state' };

export type Listener = (e: GameEvent) => void | Promise<void>;

export interface Engine {
  readonly kind: 'local' | 'chain';
  readonly canRaid: boolean;
  view(): View;
  /** UI awaits each event (for animation) before the engine continues. */
  subscribe(fn: Listener): void;
  takeTurn(steps: number, buyOffset: number): Promise<void>;
  raid(plot: number, accused: number): Promise<void>;
  /** On chain: move an idle seat on once its deadline has passed. */
  skip?(): Promise<void>;
  /** On chain: run the remaining end-of-game steps (score each seat, reveal, finalize). */
  settle?(): Promise<void>;
  dispose(): void;
}
