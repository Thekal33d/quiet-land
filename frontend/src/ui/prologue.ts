// The story intro: a short animated prologue shown on a first visit (and from "The story" on the title screen).
// Each scene drifts slowly across a painting while its lines ink in; scenes advance on their own or on a tap.

import { preference, remember } from './presentation';

interface Scene {
  art: string;
  pos: string; // where the slow pan ends
  kicker: string;
  lines: string[];
  seal?: boolean;
}

const SCENES: Scene[] = [
  {
    art: 'harbor', pos: '62% 40%', kicker: 'Quiet Land · the harbor',
    lines: ['The old Duke of Quiet Land is dead.', 'His will was read aloud in the square, and the whole harbor held its breath.'],
  },
  {
    art: 'island', pos: '40% 58%', kicker: 'The will',
    lines: ['Six seasons. Four merchants.', 'Whoever is richest when the last bell rings inherits the harbor.'],
  },
  {
    art: 'deed', pos: '50% 45%', kicker: 'Sealed deeds', seal: true,
    lines: ['Every deed is bought in secret, sealed in wax no one can break.', 'Zama’s encryption keeps it shut: not even the town clerk knows who owns what.'],
  },
  {
    art: 'rent', pos: '55% 60%', kicker: 'Hidden vaults',
    lines: ['Rent flows into hidden vaults.', 'You feel it in your purse, but never see whose door it went to.'],
  },
  {
    art: 'walk', pos: '45% 50%', kicker: 'Suspicion',
    lines: ['Watch where your rivals walk. Count their coins. Guess.', 'Call a raid on the right owner and the deed is yours. Accuse the wrong one and you pay for the slander.'],
  },
];

const SCENE_MS = 6500;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

let root: HTMLDivElement | null = null;
let index = 0;
let timer = 0;

export function prologueSeen() {
  return preference('prologue') === 'seen';
}

/** Open the prologue. `onChoice` receives 'online' or 'solo' if the player picks a mode on the last card. */
export function openPrologue(onChoice: (mode: 'online' | 'solo') => void) {
  close();
  root = document.createElement('div');
  root.id = 'prologue';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'The story of Quiet Land');
  root.innerHTML = `<div class="pro-stage"></div>
    <div class="pro-bar"><div class="pro-dots">${[...SCENES, null].map(() => '<i></i>').join('')}</div>
    <button class="pro-skip" type="button">Skip story</button></div>`;
  document.body.append(root);
  root.querySelector<HTMLButtonElement>('.pro-skip')!.onclick = () => finish();
  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    advance();
  });
  document.addEventListener('keydown', onKey);
  function onKey(e: KeyboardEvent) {
    if (!root) return document.removeEventListener('keydown', onKey);
    if (e.key === 'Escape') finish();
    else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') {
      if ((e.target as HTMLElement).closest('button') && e.key !== 'ArrowRight') return;
      e.preventDefault();
      advance();
    } else if (e.key === 'ArrowLeft' && index > 0) show(index - 1);
  }
  root.tabIndex = -1;
  choice = onChoice;
  show(0);
  root.focus();
}

let choice: (mode: 'online' | 'solo') => void = () => {};

function show(i: number) {
  if (!root) return;
  index = i;
  window.clearTimeout(timer);
  const stage = root.querySelector('.pro-stage')!;
  root.querySelectorAll('.pro-dots i').forEach((dot, k) => dot.className = k < i ? 'done' : k === i ? 'now' : '');
  for (const old of stage.querySelectorAll('.pro-scene:not(.out)')) {
    old.classList.add('out');
    window.setTimeout(() => old.remove(), reduce ? 0 : 700);
  }
  const scene = document.createElement('section');
  scene.className = 'pro-scene';
  if (i < SCENES.length) {
    const s = SCENES[i];
    scene.style.setProperty('--end', s.pos);
    scene.style.setProperty('--dur', SCENE_MS + 1200 + 'ms');
    scene.innerHTML = `<div class="pro-art" style="background-image:url('/art/${s.art}.webp')"></div>
      ${s.seal ? '<i class="piece wax pro-seal" aria-hidden="true"></i>' : ''}
      <div class="pro-text"><span class="pro-kicker">${s.kicker}</span>${s.lines.map((l, k) => `<p style="--d:${0.5 + k * 1.3}s">${l}</p>`).join('')}
      <span class="pro-hint">Tap to continue</span></div>`;
    timer = window.setTimeout(advance, SCENE_MS);
  } else {
    scene.classList.add('pro-final');
    scene.innerHTML = `<div class="pro-art" style="background-image:url('/art/harbor.webp')"></div>
      <div class="pro-text"><img src="/art/secret-empires-mark.webp" alt="Secret Empires" class="pro-mark" />
      <p style="--d:.4s">Trust no one. Build your secret empire.</p>
      <div class="pro-actions" style="--d:.9s"><button class="go big" type="button" data-mode="online"><span>Play online<small>Free · sign in with email or Google</small></span></button>
      <button class="go ghost" type="button" data-mode="solo">Practice solo first</button></div></div>`;
    scene.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => {
      b.onclick = () => {
        const mode = b.dataset.mode as 'online' | 'solo';
        finish();
        choice(mode);
      };
    });
  }
  stage.append(scene);
  if (i === SCENES.length) scene.querySelector<HTMLButtonElement>('[data-mode="online"]')?.focus({ preventScroll: true });
}

function advance() {
  if (!root) return;
  if (index < SCENES.length) show(index + 1);
}

function finish() {
  remember('prologue', 'seen');
  close();
}

function close() {
  window.clearTimeout(timer);
  if (!root) return;
  const el = root;
  root = null;
  el.classList.add('closing');
  window.setTimeout(() => el.remove(), reduce ? 0 : 450);
}
