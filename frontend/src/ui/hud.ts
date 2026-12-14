// Heads-up display: seats, feed, private toasts, full-screen flashes and plot tags.

import { NAMES, PRICE, RENT, SALARY, buyable } from '../rules';
import { canAnimate } from './motion';
import { plotArt } from './property-picker';
import type { View } from '../engine/types';
import type { World } from '../scene/world';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id: string) => document.getElementById(id)!;
export const fmt = (n: number) => n.toLocaleString('en-US');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function feed(text: string) {
  const entry = document.createElement('div');
  entry.textContent = text;
  $('feed').prepend(entry);
}

export function clearFeed() {
  $('feed').replaceChildren();
  $('toasts').replaceChildren();
  $('receipt-history').replaceChildren();
  $('receipt-empty').hidden = false;
}

type NoticeArt = 'coin-pouch' | 'wax' | 'compass' | number;

function noticeArt(art: NoticeArt) {
  return typeof art === 'number' ? plotArt(art) : `<i class="piece ${art}" aria-hidden="true"></i>`;
}

const NOTICE_MS = 7500;

function showNotice(label: string, title: string, detail: string, art: NoticeArt, kind: string, seat = -1) {
  const slip = document.createElement('div');
  slip.className = 'toast dispatch ' + kind;
  slip.style.setProperty('--life', NOTICE_MS + 'ms');
  const badge = seat >= 0 ? `<i class="portrait portrait-${seat} dispatch-who" aria-hidden="true"></i>` : '';
  slip.innerHTML = `<span class="dispatch-art">${noticeArt(art)}${badge}</span><div><span class="dispatch-label">${esc(label)}</span><strong>${esc(title)}</strong><small>${esc(detail)}</small></div><i class="dispatch-life" aria-hidden="true"></i>`;
  $('toasts').prepend(slip);
  while ($('toasts').children.length > 3) $('toasts').lastElementChild?.remove();
  window.setTimeout(() => {
    slip.classList.add('leaving');
    window.setTimeout(() => slip.remove(), reduceMotion ? 0 : 320);
  }, NOTICE_MS);
}

/** A public card for a rival's move: where they went is public, whether they bought stays sealed. */
export function rivalMove(name: string, steps: number, plot: number, seat: number) {
  showNotice('Across town', name + ' → ' + NAMES[plot], `Walked ${steps} ${steps === 1 ? 'step' : 'steps'} · any purchase stays sealed`, plot, 'rival', seat);
}

export function privateNotice(label: string, title: string, detail: string, art: NoticeArt, kind = '') {
  showNotice(label, title, detail, art, kind);
  const row = document.createElement('li');
  row.innerHTML = `${noticeArt(art)}<span><small>${esc(label)}</small><b>${esc(title)}</b>${esc(detail)}</span>`;
  $('receipt-history').prepend(row);
  $('receipt-empty').hidden = true;
}

export function toast(text: string, sub: string, kind = '') {
  showNotice('Game notice', text, sub, 'compass', kind);
}

export function flash(title: string, detail: string, art: NoticeArt) {
  const f = $('flash');
  const d = f.firstElementChild as HTMLDivElement;
  const sealing = art === 'wax' && !detail;
  d.className = sealing ? 'seal-impression' : 'raid-verdict';
  d.innerHTML = `${noticeArt(art)}<strong>${esc(title)}</strong>${detail ? '<small>' + esc(detail) + '</small>' : ''}`;
  f.style.display = 'grid';
  d.style.animation = 'none';
  void d.offsetHeight;
  d.style.animation = '';
  return new Promise<void>(resolve => window.setTimeout(() => {
    f.style.display = 'none';
    resolve();
  }, reduceMotion ? 30 : sealing ? 900 : 1600));
}

let timerKey = '';
let lastSeats = '';
let activeSeat = -1;

export function renderSeats(v: View) {
  $('rnd').textContent = String(v.round);
  const live = v.phase === 'playing';
  const balance = $('balance');
  const amount = v.cash === null ? '…' : fmt(v.cash);
  if (balance.textContent !== amount && canAnimate()) {
    balance.parentElement?.animate([{scale:'1'}, {scale:'1.12', offset:.35}, {scale:'1'}], {duration:390});
  }
  balance.textContent = amount;
  const markup = v.seats
    .map((s, k) => {
      const active = live && v.seat === k;
      const status = active ? 'Taking a turn' : s.bot ? 'Rival' : 'Player';
      const value = k === v.me ? '' : v.final ? ' · worth ' + fmt(v.final.score[k]) : ' · Cash sealed';
      return `<div class="seat ${active ? 'on' : ''}" aria-label="${esc(s.name)} · ${status}${value}" title="${esc(s.name)} · ${status}${value}"><i class="portrait portrait-${k}" aria-hidden="true"></i><b>${esc(s.name)}</b><span class="bar" id="bar${k}"></span></div>`;
    })
    .join('');
  if (markup !== lastSeats) {
    $('seats').innerHTML = markup;
    lastSeats = markup;
    timerKey = '';
    if (live && activeSeat !== v.seat && canAnimate()) {
      $('seats').querySelector('.on .portrait')?.animate([
        {translate:'0 0'}, {translate:'0 -5px', scale:'1.12', offset:.4}, {translate:'0 0'}
      ], {duration:420});
    }
    activeSeat = live ? v.seat : -1;
  }
  renderTimer(v);
}

function renderTimer(v: View) {
  const key = `${v.seat}:${v.deadline}`;
  if (!live(v) || key === timerKey) return;
  timerKey = key;
  const b = document.getElementById('bar' + v.seat);
  if (!b || !v.deadline) return;
  const total = 60_000;
  const remain = Math.max(0, v.deadline - Date.now());
  b.style.transition = 'none';
  b.style.width = Math.min(100, (remain / total) * 100) + '%';
  void b.offsetHeight;
  b.style.transition = `width ${remain / 1000}s linear`;
  b.style.width = '0%';
}
const live = (v: View) => v.phase === 'playing';

export interface PickState {
  mode: 'move' | 'buy' | 'raid';
  buy: number;
  raidPlot: number;
}

export function renderTags(world: World, v: View, ui: PickState, inspect: number, steps: number) {
  const candidates = ui.mode === 'buy' && v.seat === v.me ? buyable(v.pos[v.me]).map((choice) => choice.plot) : [];
  const destination = steps ? (v.pos[v.me] + steps) % NAMES.length : -1;
  for (const { i, tag } of world.plots) {
    const current = v.phase === 'playing' && i === v.pos[v.seat];
    const chosen = i === ui.buy || i === ui.raidPlot || i === inspect || i === destination;
    tag.className = 'tag' + (chosen ? ' chosen' : current ? ' current' : candidates.includes(i) ? ' candidate' : '');
    const prefix = i === destination ? 'Walk to' : i === ui.buy ? 'Secret buy' : current ? v.seats[v.seat].name : '';
    const distance = (i - v.pos[v.me] + NAMES.length) % NAMES.length;
    const reachable = v.phase === 'playing' && v.seat === v.me && ui.mode === 'move' && distance >= 1 && distance <= 3;
    tag.classList.toggle('walk-stop', reachable);
    if (reachable) tag.dataset.distance = String(distance);
    else delete tag.dataset.distance;
    tag.textContent = (prefix ? prefix + ' · ' : '') + NAMES[i];
    if (i === inspect && !reachable) {
      const detail = document.createElement('small');
      detail.className = 'plot-note';
      detail.textContent = i
        ? (v.mine.includes(i) ? 'Your deed' : 'Price ' + fmt(PRICE[i])) + ' · Rent ' + fmt(RENT[i])
        : 'Pass for ' + fmt(SALARY);
      tag.appendChild(detail);
    }
    tag.setAttribute(
      'aria-label',
      (reachable ? 'Walk ' + distance + ' to ' : '') + NAMES[i] + (i ? ', rent ' + RENT[i] : ', pass for ' + SALARY),
    );
  }
}

/** Place the receipt on its shop so the player sees what caused the balance change. */
export function plotFeedback(plot: number, text: string, type: 'income' | 'expense' | 'deed') {
  const board = document.getElementById('board')!;
  const markers = document.getElementById('tags')!.children;
  const target = markers.item(plot);
  if (!target || !board.clientWidth) return;
  const tile = target.getBoundingClientRect();
  const area = board.getBoundingClientRect();
  const badge = document.createElement('span');
  badge.className = 'plot-feedback ' + type;
  badge.textContent = text;
  badge.setAttribute('aria-hidden', 'true');
  badge.style.left = Math.max(40, Math.min(area.width - 40, tile.left + tile.width / 2 - area.left)) + 'px';
  badge.style.top = Math.max(32, tile.top + tile.height / 2 - area.top) + 'px';
  board.appendChild(badge);
  window.setTimeout(() => badge.remove(), 1250);
}
