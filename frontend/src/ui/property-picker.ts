import { NAMES } from '../rules';
import type { View } from '../engine/types';

export function plotArt(plot: number) {
  const x = ((plot % 4) * 100) / 3;
  const y = (Math.floor(plot / 4) * 100) / 3;
  return `<i class="plot-art" aria-hidden="true" style="background-position:${x}% ${y}%"></i>`;
}

const atlas = document.querySelector<HTMLDialogElement>('#deed-atlas')!;
const cards = atlas.querySelector<HTMLElement>('.atlas-cards')!;

export function openPropertyPicker(v: View, mode: 'ledger' | 'raid', selected: number, choose: (plot: number) => void) {
  const raid = mode === 'raid';
  atlas.querySelector('h2')!.textContent = raid ? 'Choose a raid target' : 'Property register';
  cards.innerHTML = NAMES.map((name, plot) => {
    if (raid && (!plot || v.mine.includes(plot))) return '';
    const visits = v.traffic[plot] ?? 0;
    const note = visits + (visits === 1 ? ' visit' : ' visits');
    return `<button type="button" class="atlas-deed" data-deed="${plot}" aria-pressed="${plot === selected}">
      ${plotArt(plot)}<b>${name}</b><small>${note}</small></button>`;
  }).join('');
  cards.onclick = (event) => {
    const card = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-deed]');
    if (!card) return;
    atlas.close();
    choose(Number(card.dataset.deed));
  };
  atlas.showModal();
  (cards.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? cards.querySelector('button'))?.focus();
}
