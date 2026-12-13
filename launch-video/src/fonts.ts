import { continueRender, delayRender, staticFile } from 'remotion';

// The game's own typefaces, copied from frontend/public/fonts.
const faces: [string, string, FontFaceDescriptors][] = [
  ['Cinzel', 'fonts/cinzel-700-latin.woff', { weight: '700' }],
  ['DM Serif Display', 'fonts/dm-serif-display-400-normal.woff2', { weight: '400' }],
  ['DM Serif Display', 'fonts/dm-serif-display-400-italic.woff2', { weight: '400', style: 'italic' }],
  ['DM Sans', 'fonts/dm-sans-400-normal.woff2', { weight: '400' }],
  ['DM Sans', 'fonts/dm-sans-700-normal.woff2', { weight: '700' }],
];

let started = false;
export function loadFonts() {
  if (started || typeof document === 'undefined') return;
  started = true;
  const handle = delayRender('Loading fonts');
  Promise.all(
    faces.map(async ([family, file, desc]) => {
      const face = new FontFace(family, `url(${staticFile(file)})`, desc);
      await face.load();
      document.fonts.add(face);
    }),
  ).then(() => continueRender(handle), (e) => { console.error(e); continueRender(handle); });
}

export const DISPLAY = 'Cinzel, Georgia, serif';
export const SERIF = '"DM Serif Display", Georgia, serif';
export const SANS = '"DM Sans", system-ui, sans-serif';

export const GOLD = '#f3d28c';
export const CREAM = '#fff0cf';
export const TEAL = '#0e2826';
export const WAX = '#b3281e';
