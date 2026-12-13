// Scene times in seconds. scripts/gen-score.mjs places its hits on these same times:
// change one and you must change the other.
export const FPS = 30;
export const f = (s: number) => Math.round(s * FPS);

export const SCENES = {
  coldOpen: [0, 4],
  harbor: [4, 8.5],
  portraits: [8.5, 12.6],
  deed: [12.6, 16],
  town: [16, 19],
  buy: [19, 21.5],
  route: [21.5, 23.3],
  sealPanel: [23.3, 25],
  sealed: [25, 27],
  unmask: [27, 29],
  raid: [29, 33],
  montage: [33, 38],
  fhe: [38, 43],
  numbers: [43, 47],
  trust: [47, 48.5],
  logo: [48.5, 56],
  cta: [56, 62],
} as const satisfies Record<string, readonly [number, number]>;

export const TOTAL = f(62);

/** Big hits: the whole frame shakes and flashes on these. */
export const HITS: { t: number; power: number; flash?: string }[] = [
  { t: 4, power: 0.6, flash: '#fff4dc' },
  { t: 8.5, power: 0.35 }, { t: 9.4, power: 0.35 }, { t: 10.3, power: 0.35 }, { t: 11.2, power: 0.4 },
  { t: 13.2, power: 1, flash: '#c4281d' },
  { t: 19, power: 1, flash: '#fff4dc' },
  { t: 21.5, power: 0.4 }, { t: 23.3, power: 0.4 }, { t: 25, power: 0.7, flash: '#c4281d' },
  { t: 27, power: 1, flash: '#fff4dc' },
  { t: 31.2, power: 0.9, flash: '#c4281d' },
  ...[33, 33.5, 34, 34.5, 35, 35.5, 36, 36.5, 37, 37.5].map((t) => ({ t, power: 0.45, flash: '#fff4dc' })),
  { t: 38, power: 0.8, flash: '#fff4dc' },
  { t: 43, power: 0.8 }, { t: 44.2, power: 0.85 }, { t: 45.4, power: 1, flash: '#f3d28c' },
  { t: 48.5, power: 1.2, flash: '#fff4dc' },
  { t: 56, power: 0.7, flash: '#fff4dc' },
];
