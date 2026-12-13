// Game rules. Mirrors SecretEmpires.sol: keep these in step with the contract.

export const SEATS = 4;
export const PLOTS = 16;
export const ROUNDS = 6;
export const TOTAL_TURNS = SEATS * ROUNDS;
export const BUY_RANGE = 6;
export const START_CASH = 1000;
export const SALARY = 100;
export const RAID_FEE = 100;
export const SLANDER = 150;

export const NAMES = [
  'Town Square', 'Bakery', 'Docks', 'Market', 'Arcade', 'Mill', 'Chapel', 'Forge',
  'Tailor', 'Cinema', 'Library', 'Garage', 'Diner', 'Florist', 'Barber', 'Hotel',
];
export const PRICE = [0, 120, 260, 180, 220, 140, 300, 200, 160, 240, 130, 190, 150, 110, 170, 280];
export const RENT = [0, 40, 80, 50, 70, 40, 90, 60, 50, 70, 40, 60, 50, 30, 50, 80];

export const SEAT_STYLE = [
  { name: 'You', color: 0x326976, css: '#326976' },
  { name: 'Kemi', color: 0xb65e40, css: '#b65e40' },
  { name: 'Bayo', color: 0x397b53, css: '#397b53' },
  { name: 'Zara', color: 0x8c5979, css: '#8c5979' },
];

/** Plots a player standing on `from` may secretly buy: offsets 1..6, skipping Town Square. */
export function buyable(from: number): { plot: number; offset: number }[] {
  const out: { plot: number; offset: number }[] = [];
  for (let k = 1; k <= BUY_RANGE; k++) {
    const plot = (from + k) % PLOTS;
    if (plot !== 0) out.push({ plot, offset: k });
  }
  return out;
}
