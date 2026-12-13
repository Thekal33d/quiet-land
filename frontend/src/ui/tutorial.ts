import { NAMES, PRICE, buyable } from '../rules';
import type { View } from '../engine/types';

export type Lesson = 'off' | 'planning' | 'receipt';
interface Plan {
  steps: number;
  buy: number;
  mode: 'buy' | 'move' | 'raid';
}

export function tutorialStep(lesson: Lesson, v: View, plan: Plan, walkOnly: boolean) {
  if (lesson === 'receipt') return 4;
  if (!plan.steps) return 1;
  if (plan.buy >= 0 || walkOnly) return 3;
  return buyable(v.pos[v.me]).some(({plot}) => !v.mine.includes(plot) && (v.cash === null || v.cash >= PRICE[plot])) ? 2 : 3;
}

export function suggestedDeed(v: View, plan: Plan) {
  const choices = buyable(v.pos[v.me]).map(({plot}) => plot)
    .filter(plot => !v.mine.includes(plot) && (v.cash === null || v.cash >= PRICE[plot]));
  const destination = (v.pos[v.me] + plan.steps) % NAMES.length;
  return choices.find(plot => plot !== destination) ?? choices[0];
}

export function lessonCard(step: number, v: View, plan: Plan) {
  const from = v.pos[v.me];
  const next = NAMES[(from + 1) % NAMES.length];
  const destination = NAMES[(from + plan.steps) % NAMES.length];
  const suggested = suggestedDeed(v, plan);
  const headings = ['Choose your landing', 'Pick a secret deed', 'Seal your plan', 'Read your receipt'];
  const pieces = ['compass', 'wax', 'wax', 'coin-pouch'];
  const instructions = [
    'Try ' + next + ', one stop away. Tap its marker or route ticket.',
    'You’re walking to ' + destination + '. Try buying ' + (suggested !== undefined ? NAMES[suggested] + ' for ' + PRICE[suggested] + ' coins' : 'a deed') + '.',
    'Walk to ' + destination + (plan.buy > 0 ? ' and try to buy ' + NAMES[plan.buy] : ' without buying') + '. Press Seal move to commit.',
    'Check your private account to see what happened on your turn.'
  ];
  let action = '';
  if (step === 4) action = '<button id="lesson-receipt">Open receipt</button>';
  else if (step === 1 && plan.mode !== 'move') action = '<button id="lesson-route">Show routes</button>';
  else if (step === 2 && plan.mode !== 'buy') action = '<button id="lesson-buy">Show deeds</button>';
  else if (step === 2) action = '<button id="lesson-walk">Walk only</button>';
  else if (step === 3 && plan.mode === 'raid') action = '<button id="lesson-route">Show plan</button>';
  return `<aside class="coach lesson" data-step="${step}" aria-label="Interactive tutorial">
    <i class="piece ${pieces[step-1]}" aria-hidden="true"></i>
    <div class="lesson-copy"><small>Guided turn · ${step} of 4</small><strong>${headings[step-1]}</strong><p>${instructions[step-1]}</p></div>
    <div class="lesson-actions">${action}<button id="skip-guide">Skip guide</button></div></aside>`;
}
