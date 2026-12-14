// Live miniatures of the turn tray for the rulebook: the same cards, buttons and receipts as the real game,
// playing themselves on a loop so a new player sees what each step looks like before the first turn.

import { NAMES, PRICE, RENT, RAID_FEE, buyable } from '../rules';
import { plotArt } from './property-picker';
import { icon } from './presentation';

const RIVALS = ['Kemi', 'Bayo', 'Zara'];

function orders(active: 'Walk' | 'Buy' | 'Raid') {
  return `<div class="orders">${(['Walk', 'Buy', 'Raid'] as const)
    .map((o) => `<button type="button" aria-pressed="${o === active}">${icon(o === 'Walk' ? 'walk' : o === 'Buy' ? 'seal' : 'flag')}${o}</button>`)
    .join('')}</div>`;
}

function seal(label = 'Seal move', on = true) {
  return `<div class="commit"><button type="button" class="seal-action" ${on ? '' : 'disabled'}><i class="piece wax" aria-hidden="true"></i>${label}</button><small class="demo-summary"></small></div>`;
}

function dispatch(kind: string, label: string, title: string, detail: string, art: string, seat = -1) {
  return `<div class="toast dispatch ${kind}"><span class="dispatch-art">${art}${seat >= 0 ? `<i class="portrait portrait-${seat} dispatch-who" aria-hidden="true"></i>` : ''}</span>
    <div><span class="dispatch-label">${label}</span><strong>${title}</strong><small>${detail}</small></div></div>`;
}

export function guideDemo(tab: string): string {
  let body = '';
  if (tab === 'Walk')
    body = `<div class="demo-row">${orders('Walk')}<span class="demo-cap">Your turn · Town Square</span></div>
      <div class="demo-tray"><div class="choices move">${[1, 2, 3].map((n) => `<button type="button" class="route-pass" data-demo="${n}" aria-pressed="false">
        <span class="route-stub">${n}</span>${plotArt(n)}<span class="route-place"><small>${['One stop', 'Two stops', 'Three stops'][n - 1]}</small><b>${NAMES[n]}</b></span></button>`).join('')}</div>${seal()}</div>`;
  else if (tab === 'Buy')
    body = `<div class="demo-row">${orders('Buy')}<span class="demo-cap">Deeds you can reach from Town Square</span></div>
      <div class="demo-tray"><div class="choices buy"><div class="card-hand">${buyable(0).slice(0, 5).map(({ plot }) => `<button type="button" class="hand-card" data-demo="${plot}" aria-pressed="false">
        <span class="card-price">${icon('coin')}${PRICE[plot]}</span>${plotArt(plot)}<b>${NAMES[plot]}</b><small>Rent ${RENT[plot]}</small></button>`).join('')}</div></div>${seal()}</div>
      <div class="demo-stamp" aria-hidden="true"><i class="piece wax"></i><b>Move sealed</b></div>`;
  else if (tab === 'Rent')
    body = `<div class="demo-cards">${dispatch('up', 'Rent received', '+80 in your vault', 'Bayo visited your Docks.', plotArt(2))}
      ${dispatch('rival', 'Across town', 'Bayo → Docks', 'Walked 2 steps · any purchase stays sealed', plotArt(2), 2)}
      ${dispatch('down', 'Rent paid', '−40 coins', 'Bakery collected rent on your visit.', plotArt(1))}</div>
      <p class="demo-note">Only you see your receipts. Rivals see the move, never the money.</p>`;
  else if (tab === 'Raid')
    body = `<div class="demo-row">${orders('Raid')}<span class="demo-cap">Target: the Docks</span></div>
      <div class="demo-tray"><div class="choices raid"><div class="target-deed demo-target">${plotArt(2)}<b>Docks</b></div>
      <div class="suspects">${RIVALS.map((n, i) => `<button type="button" class="suspect" data-demo="${i}" aria-pressed="false"><i class="portrait portrait-${i + 1}" aria-hidden="true"></i><b>${n}</b></button>`).join('')}</div></div>
      <div class="commit"><button type="button" class="seal-action">${icon('flag')} Raid · ${RAID_FEE} ${icon('coin')}</button><small class="demo-summary"></small></div></div>`;
  else
    body = `<table class="demo-score"><thead><tr><th></th><th>Coins</th><th>Deeds + vaults</th><th>Total</th></tr></thead><tbody>
      ${[['You', 0, 640, 720], ['Kemi', 1, 820, 310], ['Bayo', 2, 450, 590], ['Zara', 3, 905, 180]]
        .map(([n, s, c, d], i) => `<tr style="--i:${i}"><td><i class="portrait portrait-${s}"></i>${n}</td><td>${c}</td><td class="demo-reveal">${d}</td><td><b data-count="${Number(c) + Number(d)}">0</b></td></tr>`).join('')}
      </tbody></table>`;
  return `<div class="guide-demo" data-demo-tab="${tab}" inert aria-hidden="true">${body}</div>`;
}

/** Bring the miniature to life. Returns a function that stops it. */
export function animateDemo(root: HTMLElement): () => void {
  const demo = root.querySelector<HTMLElement>('.guide-demo');
  if (!demo || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const tab = demo.dataset.demoTab;
  const picks = [...demo.querySelectorAll<HTMLElement>('[data-demo]')];
  const summary = demo.querySelector<HTMLElement>('.demo-summary');
  let step = 0;
  const tick = () => {
    if (tab === 'Walk') {
      const n = step % 3;
      picks.forEach((p, i) => p.setAttribute('aria-pressed', String(i === n)));
      if (summary) summary.textContent = `Walk to ${NAMES[n + 1]} · No purchase`;
    } else if (tab === 'Buy') {
      const phase = step % 4;
      const pick = picks[1]; // the Docks
      picks.forEach((p) => p.setAttribute('aria-pressed', String(p === pick && phase >= 1)));
      if (summary) summary.textContent = phase >= 1 ? `Walk to Bakery · Try to buy Docks for ${PRICE[2]}` : 'Pick a deed, then a route';
      demo.classList.toggle('stamped', phase === 3);
    } else if (tab === 'Raid') {
      const n = step % 4;
      picks.forEach((p, i) => p.setAttribute('aria-pressed', String(i === n)));
      if (summary) summary.textContent = n < 3 ? `${RIVALS[n]} · Docks. A miss costs up to 150 extra coins.` : 'Name the owner you suspect';
    } else if (tab === 'Rent') {
      demo.querySelectorAll<HTMLElement>('.dispatch').forEach((d, i) => {
        d.style.animation = 'none';
        void d.offsetWidth;
        d.style.animation = '';
        d.style.animationDelay = i * 0.35 + 's';
      });
    } else {
      demo.querySelectorAll<HTMLElement>('[data-count]').forEach((b) => {
        const end = Number(b.dataset.count);
        const start = performance.now();
        const run = (now: number) => {
          const k = Math.min(1, (now - start) / 1200);
          b.textContent = Math.round(end * k).toLocaleString('en-US');
          if (k < 1) requestAnimationFrame(run);
        };
        requestAnimationFrame(run);
      });
      const best = [...demo.querySelectorAll<HTMLElement>('tbody tr')].sort(
        (a, b) => Number(b.querySelector<HTMLElement>('[data-count]')!.dataset.count) - Number(a.querySelector<HTMLElement>('[data-count]')!.dataset.count),
      )[0];
      demo.querySelectorAll('tbody tr').forEach((r) => r.classList.toggle('winner', r === best));
    }
    step++;
  };
  tick();
  const ms = tab === 'Rent' || tab === 'Win' ? 4200 : 1500;
  const timer = window.setInterval(tick, ms);
  return () => window.clearInterval(timer);
}
