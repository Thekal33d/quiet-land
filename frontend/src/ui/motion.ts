import { plotArt } from './property-picker';

const preference = matchMedia('(prefers-reduced-motion: reduce)');
export function canAnimate() {
  return !preference.matches && !document.hidden;
}

export function dealHand(hand: HTMLElement) {
  if (!canAnimate()) return;
  Array.from(hand.querySelectorAll('button')).forEach((card, index) => {
    card.animate([
      { opacity: 0, translate: '-12px 13px', rotate: '-7deg' },
      { opacity: 1, translate: '0 0', rotate: '0deg' }
    ], { duration: 280, delay: index * 34, easing: 'cubic-bezier(.18,.74,.25,1)', fill: 'backwards' });
  });
}

/** Send the purchased deed to its building. The receipt remains the source of truth. */
export function dispatchDeed(plot: number, origin?: DOMRect) {
  if (!origin || !canAnimate()) return;
  const board = document.getElementById('board')!;
  const target = board.querySelector<HTMLElement>('[data-plot="' + plot + '"]');
  if (!target || !board.clientWidth) return;
  const box = target.getBoundingClientRect();
  const x = box.left + box.width / 2, y = box.bottom;
  if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) return;
  const card = document.createElement('div');
  card.className = 'deed-in-flight';
  card.setAttribute('aria-hidden', 'true');
  card.innerHTML = plotArt(plot) + '<i class="piece wax"></i>';
  card.style.left = x + 'px';
  card.style.top = y + 'px';
  board.appendChild(card);
  const dx = origin.left + origin.width / 2 - x;
  const dy = origin.top + origin.height / 2 - y;
  const flight = card.animate([
    { transform: `translate(${dx}px,${dy}px) rotate(-9deg) scale(.8)`, opacity: 0 },
    { transform: `translate(${dx * .60}px,${dy * .48 - 40}px) rotate(7deg) scale(1)`, opacity: 1, offset: .4 },
    { transform: 'translate(0,0) rotate(0) scale(.42)', opacity: 1, offset: .88 },
    { transform: 'translate(0,0) scale(.3)', opacity: 0 }
  ], {duration: 700, easing: 'cubic-bezier(.24,.55,.35,1)'});
  flight.onfinish = flight.oncancel = () => card.remove();
}
