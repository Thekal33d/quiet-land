import './styles.css';
import './title.css';
import './selections.css';
import './tabletop.css';
import './folios.css';
import './motion.css';
import './working.css';
import './story.css';
import { openPrologue, prologueSeen } from './ui/prologue';
import { lessonCard, suggestedDeed, tutorialStep, type Lesson } from './ui/tutorial';
import { dealHand, dispatchDeed } from './ui/motion';
import { openPropertyPicker, plotArt } from './ui/property-picker';
import type { Wallet } from './engine/chain';
import { CHAIN_ID, CONTRACT, WEB3AUTH_CLIENT_ID, chainReady } from './chain/config';
import { LocalEngine, sleep } from './engine/local';
import type { Engine, GameEvent, View } from './engine/types';
import { NAMES, PRICE, RENT, RAID_FEE, SEAT_STYLE, START_CASH, buyable } from './rules';
import type { World } from './scene/world';
import { setupPresentation, chime, harborAudio, preference, remember, icon } from './ui/presentation';
import { clearFeed, feed, flash, fmt, plotFeedback, privateNotice, renderSeats, renderTags, rivalMove, toast, type PickState } from './ui/hud';

const $ = (id: string) => document.getElementById(id);
const panel = $('panel')!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- state ----------

let engine: Engine | null = null;
let wallet: Wallet | null = null;
let busy = ''; // non-empty while a move is being sealed / animated
/** Latest progress line while busy, and when the wait began (for the elapsed timer). */
let busyNote = '';
let busyAt = 0;
let busyStage = -1; // index into SEAL_STAGES while an on-chain move is in flight
/** Stage names and lines; a Web3Auth wallet signs by itself, MetaMask asks the player to approve. */
const sealStages = () => ['Encrypt', viaEmail ? 'Send' : 'Approve', 'Confirm', 'Reveal'];
const stageText = (i: number) =>
  [
    'Encrypting your choice with Zama…',
    viaEmail ? 'Your game wallet is signing and sending it…' : 'Approve the transaction in MetaMask',
    'Waiting for the next Sepolia block (about 12s)…',
    'Decrypting your private result…',
  ][i];
const STAGE_OF: Record<string, number> = {
  'Sealing your move…': 0,
  'Confirm the transaction in your wallet': 1,
  'Sealed move sent · waiting for the block': 2,
};
/** Signed in through Web3Auth, so the game's faucet can top the wallet up. */
let viaEmail = false;
/** The connected wallet holds too little Sepolia ETH to play, and why the faucet didn't help (if it was asked). */
let lowFunds = false;
let ethBalance = ''; // the connected wallet's Sepolia ETH, for display
let faucetMsg = '';
const MIN_ETH = 1_000_000_000_000_000n; // 0.001 ETH, the faucet's own threshold

let homeMsg = '';
const ui: PickState & { steps: number; raidWho: number } = { mode: 'move', buy: -1, raidPlot: -1, steps: 0, raidWho: -1 };

let world: World | null = null;
let atHome = !new URLSearchParams(location.search).has('game');
let lesson: Lesson = 'off';
let walkOnly = false;
let lessonOutcome = '';
let recordingLessonTurn = false;
let deedOrigin: DOMRect | undefined;
let inspect = -1;

let loadingWorld = false;
let webglFailed = false;
let submitting = false;
let lastReceipt = '';
let announcedRound = 0;
function announceRound(round: number) {
  if (announcedRound === round) return;
  announcedRound = round;
  const arrival = $('arrival')!;
  arrival.textContent = round === 6 ? 'The final round' : 'Round ' + ['', 'I', 'II', 'III', 'IV', 'V'][round];
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    arrival.getAnimations().forEach((a) => a.cancel());
    arrival.animate(
      [
        { opacity: 0, offset: 0 },
        { opacity: 1, offset: 0.17 },
        { opacity: 1, offset: 0.6 },
        { opacity: 0, offset: 1 },
      ],
      { duration: 1650 },
    );
  }
  if (round > 1) chime([330, 494, 659]);
}
setupPresentation();

async function loadHarbor() {
  if (world || loadingWorld) return;
  loadingWorld = true;
  webglFailed = false;
  $('board-message')!.textContent = 'Opening the harbor…';
  $('board-message')!.hidden = false;
  try {
    const { World } = await import('./scene/world');
    world = new World($('stage')!, $('tags')!, tapPlot);
    world.placePawns(view().pos);
  } catch (error) {
    console.warn('Harbor renderer unavailable', error);
    $('stage')!.replaceChildren();
    $('tags')!.replaceChildren();
    webglFailed = true;
  } finally {
    loadingWorld = false;
    render();
  }
}
function finishGuide() {
  lesson = 'off';
  walkOnly = false;
  remember('walkthrough', 'seen');
}
function showHome() {
  if (busy && !engine) return;
  atHome = true;
  homeMsg = '';
  if (!engine) history.replaceState(null, '', location.pathname);
  render();
  window.scrollTo(0, 0);
  $(engine ? 'practice' : 'toChain')!.focus({ preventScroll: true });
}

const view = (): View =>
  engine?.view() ?? {
    phase: 'lobby',
    round: 1,
    seat: 0,
    me: 0,
    seats: SEAT_STYLE.map((s, k) => ({ name: s.name, bot: k > 0 })),
    pos: [0, 0, 0, 0],
    traffic: Array(16).fill(0),
    cash: START_CASH,
    mine: [],
    vault: null,
    raidUsed: false,
    deadline: null,
    canSkip: false,
  };

const myTurn = (v: View) => v.phase === 'playing' && v.seat === v.me && !busy;

function resetPick() {
  Object.assign(ui, { mode: 'move', buy: -1, raidPlot: -1, steps: 0, raidWho: -1 });
}

// ---------- events from the engine ----------

async function onEvent(e: GameEvent) {
  const v = view();
  switch (e.t) {
    case 'started':
      world?.placePawns(v.pos);
      chime([330, 392, 523]);
      break;
    case 'move': {
      if (e.seat === v.me && busyStage >= 0) noteProgress('', 3);
      const dest = (e.from + e.steps) % NAMES.length;
      if (e.seat !== v.me)
        rivalMove(v.seats[e.seat].name, e.steps, dest, e.seat);
      await world?.walk(e.seat, e.from, e.steps);
      break;
    }
    case 'salary':
      plotFeedback(0, '+' + fmt(e.amount), 'income');
      privateNotice('Town salary', '+' + fmt(e.amount) + ' coins', 'Collected at Town Square.', 'coin-pouch', 'up');
      break;
    case 'rentPaid':
      plotFeedback(e.plot, '−' + fmt(e.amount), 'expense');
      world?.coinsToVault(v.me, e.plot, 4);
      privateNotice('Rent paid', '−' + fmt(e.amount) + ' coins', NAMES[e.plot] + ' collected rent on your visit.', e.plot, 'down');
      break;
    case 'rentReceived':
      chime([659, 784]);
      if (e.plot >= 0 && e.seat >= 0) {
        plotFeedback(e.plot, '+' + fmt(e.amount), 'income');
        world?.coinsToVault(e.seat, e.plot, 7);
        privateNotice('Rent received', '+' + fmt(e.amount) + ' in your vault', v.seats[e.seat].name + ' visited your ' + NAMES[e.plot] + '.', e.plot, 'up');
      } else privateNotice('Rent received', '+' + fmt(e.amount) + ' in rent', 'A rival visited your property.', 'coin-pouch', 'up');
      break;
    case 'landed':
      privateNotice('Arrival', NAMES[e.plot], e.own ? 'Your own property. No rent due.' : 'No rent due on this visit.', e.plot);
      break;
    case 'buy':
      if (recordingLessonTurn) lessonOutcome += e.ok
        ? ' You bought the ' + NAMES[e.plot] + ' for ' + PRICE[e.plot] + ' coins.'
        : ' Your bid for the ' + NAMES[e.plot] + ' missed. You kept the coins.';
      lastReceipt = e.ok ? 'Deed secured · ' + NAMES[e.plot] : 'Purchase missed · ' + NAMES[e.plot];
      if (e.ok) {
        if (!atHome) dispatchDeed(e.plot, deedOrigin);
        plotFeedback(e.plot, 'Deed sealed', 'deed');
        chime([523, 659, 784]);
      }
      privateNotice(e.ok ? 'Deed secured' : 'Purchase missed', NAMES[e.plot],
        e.ok ? PRICE[e.plot] + ' coins paid. Ownership is secret.' : 'Already owned or too costly. No coins spent.',
        e.plot, e.ok ? 'up' : 'down');
      break;
    case 'raidStart':
      plotFeedback(e.plot, 'Under raid', 'expense');
      chime([294, 262]);
      panel.innerHTML = `<h2>Raid at the ${NAMES[e.plot]}</h2><p>Opening the sealed accusation…</p>`;
      await world?.raidStart(e.plot);
      break;
    case 'raidEnd': {
      const who = v.seats[e.seat].name;
      const acc = e.accused === v.me ? 'you' : v.seats[e.accused].name;
      world?.raidEnd(e.plot, e.hit);
      if (e.hit) {
        world?.coinsFromVault(e.plot, e.seat, 10);
        const loot = e.loot === null ? ' and its sealed vault.' : e.loot ? ' and ' + fmt(e.loot) + ' vault coins.' : '.';
        await flash('Deed seized', who + ' claimed the ' + NAMES[e.plot] + loot, e.plot);
        feed(`Raid succeeded: the ${NAMES[e.plot]} now belongs to ${e.seat === v.me ? 'you' : who}`);
        if (e.accused === v.me) privateNotice('Deed lost', NAMES[e.plot], who + ' seized it in a raid.', e.plot, 'down');
      } else {
        const fine = e.fine === null ? 'a slander fine' : fmt(e.fine) + ' coins';
        await flash('False accusation', who + ' paid ' + acc + ' ' + fine + ' for slander.', 'wax');
        feed(`Raid failed: ${who} paid ${acc} ${e.fine === null ? 'a sealed fine' : e.fine}`);
        if (e.accused === v.me)
          privateNotice('Slander payment', e.fine === null ? 'Fine received' : '+' + fmt(e.fine) + ' coins', 'You were wrongly accused.', 'coin-pouch', 'up');
      }
      break;
    }
    case 'feed':
      feed(e.text);
      if (busy || submitting) noteProgress(e.text);
      break;
    case 'error':
      toast(e.text, 'Nothing was sent', 'down');
      busy = '';
      break;
    case 'reveal':
      panel.innerHTML = '<h2>Final round over</h2><p>Every deed is being revealed.</p>';
      chime([330, 392, 494, 659]);
      await world?.reveal(e.owner);
      await sleep(400);
      break;
    case 'state':
      break;
  }
  if (e.t === 'state' || e.t === 'reveal' || e.t === 'started') {
    if (!myTurn(view()) && !busy) resetPick();
    render();
  } else {
    paintHud();
  }
}

function attach(e: Engine) {
  engine?.dispose();
  engine = e;
  announcedRound = 0;
  clearFeed();
  e.subscribe(onEvent);
  void loadHarbor();
  world?.placePawns(e.view().pos);
  render();
}

// ---------- working state ----------

/** Show a progress line in the open working card (and advance the on-chain move stepper). */
function noteProgress(text: string, stage = STAGE_OF[text]) {
  if (stage !== undefined && stage > busyStage) busyStage = stage;
  busyNote = stage !== undefined ? stageText(stage) : text;
  const card = panel.querySelector('.working');
  if (!card) return;
  card.querySelector('.working-note')!.textContent = text;
  card.querySelectorAll('.working-steps li').forEach((li, i) => {
    li.className = i < busyStage ? 'done' : i === busyStage ? 'now' : '';
  });
}

function startWork(label: string, stages = false) {
  busy = label;
  busyNote = '';
  busyAt = Date.now();
  busyStage = stages ? 0 : -1;
  if (stages) busyNote = stageText(0);
}

function workingCard(title: string) {
  if (!busyAt) busyAt = Date.now();
  const steps = busyStage >= 0
    ? `<ol class="working-steps">${sealStages().map((n, i) => `<li class="${i < busyStage ? 'done' : i === busyStage ? 'now' : ''}"><span>${n}</span></li>`).join('')}</ol>`
    : '';
  const chain = engine?.kind === 'chain' || !engine;
  return `<div class="working"><span class="working-seal" aria-hidden="true"><i class="ring"></i><i class="ring r2"></i><i class="piece wax"></i></span><div class="working-body">
    <span class="eyebrow">${chain ? 'Sepolia · encrypted with Zama' : 'Practice table'}</span>
    <h2>${esc(title)}</h2>${steps}
    <p><span class="working-note">${esc(busyNote || (chain ? 'Talking to the chain…' : ''))}</span> <span class="elapsed" data-since="${busyAt}"></span></p>
  </div></div>`;
}

// Tick the elapsed counter of an open working card without re-rendering.
window.setInterval(() => {
  const el = panel.querySelector<HTMLElement>('.working .elapsed');
  if (!el) return;
  const s = Math.floor((Date.now() - Number(el.dataset.since)) / 1000);
  el.textContent = s >= 2 ? s + 's' : '';
}, 500);

// ---------- render ----------

function paintHud() {
  const v = view();
  renderSeats(engine?.kind === 'local' ? { ...v, deadline: null } : v);
  if (world) {
    const steps = myTurn(v) && !submitting ? ui.steps : 0;
    renderTags(world, v, ui, inspect, steps);
    const lessonStep = lesson === 'planning' && myTurn(v) ? tutorialStep(lesson, v, ui, walkOnly) : 0;
    const suggested = lessonStep === 1 && ui.mode === 'move' ? (v.pos[v.me] + 1) % NAMES.length
      : lessonStep === 2 && ui.mode === 'buy' ? suggestedDeed(v, ui) : -1;
    for (const plot of world.plots) plot.tag.toggleAttribute('data-tutorial-target', plot.i === suggested);
    world.setDaylight(v.round);
    world.setTurn(v.seat, v.pos[v.me], steps);
  }
  world?.setOwnership(v.mine, v.final?.owner);
}

function render() {
  $('home')!.hidden = !atHome;
  $('table')!.hidden = atHome;
  $('table')!.classList.toggle('pre-game', !engine);
  harborAudio(!atHome && Boolean(engine));
  $('practice')!.hidden = !engine;
  $('practice')!.querySelector('span')!.textContent = engine && view().phase === 'end' ? 'View results' : 'Resume table';
  $('solo')!.hidden = Boolean(engine);
  $('toChain')!.hidden = Boolean(engine);
  $('leave-table')!.hidden = !engine;
  $('toasts')!.hidden = atHome;
  $('flash')!.toggleAttribute('inert', atHome);
  document.body.classList.toggle('at-home', atHome);
  world?.setActive(!atHome && !document.hidden);
  const canTeach = engine ? engine.kind === 'local' : atHome;
  $('replay-guide')!.hidden = !canTeach;
  $('start-tutorial')!.hidden = !canTeach;
  if (atHome) return;
  $('board-message')!.hidden = Boolean(world);
  if (webglFailed) $('board-message')!.textContent = '3D rendering is unavailable. You can still play using the turn controls.';
  $('show-camera')!.hidden = !world;
  if (!world) $('camera-controls')!.hidden = true;
  $('retry-harbor')!.hidden = !webglFailed;
  $('table-mode')!.textContent = engine?.kind === 'local' ? 'Practice' : 'Sepolia';
  if (!busy && !submitting) {
    busyAt = 0;
    busyStage = -1;
    busyNote = '';
  }
  const v = view();
  renderLedger(v);
  if (v.phase === 'playing' && world) announceRound(v.round);
  const planning = Boolean(engine && !busy && !submitting && v.phase === 'playing' && v.seat === v.me);
  const working = Boolean(busy) || (Boolean(engine) && v.phase === 'playing' && v.seat === v.me && submitting);
  panel.dataset.state = planning ? 'plan' : working && engine ? 'watch' : !engine || v.phase === 'lobby' || v.phase === 'end' ? 'sheet' : 'watch';
  panel.toggleAttribute('data-working', working);
  $('table')!.dataset.phase = v.phase;
  paintHud();
  const focus = panel.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  let h = '';
  if (busy) h = workingCard(busy);
  else if (!engine) h = homePanel();
  else if (v.phase === 'lobby') h = waitingRoom(v);
  else if (v.phase === 'playing' && v.seat === v.me && !submitting) h = planPanel(v);
  else if (v.phase === 'playing' && v.seat === v.me) h = workingCard('Resolving your move…');
  else if (v.phase === 'playing') {
    const s = v.seats[v.seat];
    const note = v.canSkip
      ? 'Their time is up. Anyone may move this seat on: it walks one stop and buys nothing.'
      : engine.kind === 'chain' && s.bot ? 'Waiting for the operator to move this seat.' : 'Watch where they land.';
    h = `<span class="thinking"><i class="portrait portrait-${v.seat}" aria-hidden="true"></i></span><div><span class="eyebrow">Across town</span><h2>${esc(s.name)}’s turn<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></h2><p>${note}</p>${
      v.canSkip ? '<button class="go ghost" id="skip-seat">Skip this turn</button>' : ''
    }</div>`;
  } else if (v.phase === 'scoring') h = scoringPanel(v);
  else h = endPanel(v);
  const oldHand = panel.querySelector<HTMLElement>('.card-hand');
  const handScroll = oldHand?.scrollLeft ?? 0;
  if (lesson === 'receipt' && v.phase === 'end') h = lessonCard(4, v, ui) + h;
  panel.innerHTML = h;
  const newHand = panel.querySelector<HTMLElement>('.card-hand');
  if (newHand && newHand.dataset.hand === oldHand?.dataset.hand) newHand.scrollLeft = handScroll;
  if (newHand && !oldHand) dealHand(newHand);
  bind();
  if (focus) {
    const target = Array.from(panel.querySelectorAll<HTMLElement>('button, input, select')).find((el) =>
      focus.id ? el.id === focus.id : Object.keys(focus.dataset).some((key) => el.dataset[key] === focus.dataset[key]),
    );
    (target ?? panel.querySelector<HTMLElement>('[data-guided="true"]'))?.focus({ preventScroll: true });
  }
}

function ledgerPlot(v: View) {
  return inspect >= 0 ? inspect : v.pos[v.me] ?? 0;
}

function renderLedger(v: View) {
  const plot = ledgerPlot(v);
  $('ledger-coins')!.textContent = v.cash === null ? '…' : fmt(v.cash);
  $('ledger-deeds')!.textContent = String(v.mine.length);
  $('ledger-round')!.textContent = v.phase === 'end' ? 'Final accounts' : 'Round ' + v.round + ' of 6';
  const fields: [string, string][] = plot
    ? [['Price', fmt(PRICE[plot])], ['Rent', fmt(RENT[plot])]]
    : [['Passing salary', '100']];
  fields.push(['Visits', String(v.traffic[plot] ?? 0)]);
  if (plot) {
    const owner = v.final?.owner[plot];
    fields.push(['Owner', owner !== undefined ? (owner < 0 ? 'Unowned' : v.seats[owner].name) : v.mine.includes(plot) ? 'You' : 'Sealed']);
    const vault = v.final?.vault?.[plot] ?? v.vault?.[plot];
    if (vault !== undefined) fields.push(['Vault', fmt(vault)]);
  }
  $('board-caption')!.innerHTML = `<div class="registered-plot">${plotArt(plot)}<h4>${NAMES[plot]}</h4></div>
    <dl class="account-lines">${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
  const receipt = document.querySelector<HTMLElement>('#ledger .receipt')!;
  receipt.hidden = !lastReceipt;
  receipt.textContent = lastReceipt;
  ($('locate-plot') as HTMLButtonElement).disabled = !world;
}

const DISCLAIMER = '<p class="disclaimer">This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>';

function homePanel() {
  return homeBody() + DISCLAIMER;
}

function homeBody() {
  if (!chainReady())
    return `<div class="kicker">Online table</div><h2>Play on Sepolia</h2><p>${!CONTRACT ? 'Online tables open when a game contract is connected to this edition.' : 'Open this game in a browser with a wallet to join a Sepolia table.'} Practice is always available.</p><button class="go" id="back">Back to game room</button>`;
  const id = new URLSearchParams(location.search).get('game') ?? '';
  const stage = !wallet ? 0 : lowFunds ? 1 : 2;
  const steps = `<ol class="onboard" aria-label="Getting started">${['Sign in', 'Free test ETH', 'Play'].map((n, i) =>
    `<li class="${i < stage ? 'done' : i === stage ? 'now' : ''}"><i>${i < stage ? '✓' : i + 1}</i>${n}</li>`).join('')}</ol>`;
  const err = homeMsg ? `<p class="err">${esc(homeMsg)}</p>` : '';
  const back = `<button class="link-back" id="back">← Back to the harbor</button>`;
  if (!wallet) {
    const email = WEB3AUTH_CLIENT_ID
      ? `<button class="go big" id="signin"><span>Sign in with email or Google<small>No wallet needed · free test ETH included</small></span></button>`
      : '';
    const metamask = window.ethereum ? `<button class="go${email ? ' ghost' : ' big'}" id="connect">I have MetaMask</button>` : '';
    return `${steps}<h2>Play online</h2><p>Play bots or friends on Sepolia. Every purchase is encrypted with Zama, so no rival can see what you own.${id ? ` You were invited to game <b>#${esc(id)}</b>.` : ''}</p>
    ${err}${email}${metamask}${back}`;
  }
  const who = `<p class="signed-in"><span class="dot"></span>Signed in · <b>${wallet.address.slice(0, 6)}…${wallet.address.slice(-4)}</b>${ethBalance ? ` · ${ethBalance} test ETH` : ''}</p>`;
  if (lowFunds)
    return `${steps}<h2>One moment: gas money</h2>${who}<p>Every move is a Sepolia transaction, so your wallet needs a little test ETH. It's free and has no real value.</p>
    ${err}${faucetMsg ? `<p class="err">${esc(faucetMsg)}</p>` : ''}
    ${viaEmail ? '<button class="go big" id="faucet"><span>Get free test ETH<small>0.003 ETH, enough for several games</small></span></button>'
      : '<p class="tiny">Get some from a Sepolia faucet (for example sepoliafaucet.com), then come back. Or sign in with email instead to get it free.</p><button class="go" id="recheck">I have test ETH now</button>'}
    ${back}`;
  const last = lastTable();
  const invited = id && id !== last;
  return `${steps}<h2>${invited ? `Join game #${esc(id)}` : 'Ready to play'}</h2>${who}${err}
    ${invited ? `<button class="go big" id="join-invite"><span>Take a seat at #${esc(id)}<small>Your wallet confirms one transaction</small></span></button>` : ''}
    ${last ? `<button class="go${invited ? ' ghost' : ' big'}" id="continue"><span>Continue game #${esc(last)}${invited ? '' : '<small>Back to your seat</small>'}</span></button>` : ''}
    <button class="go${invited || last ? ' ghost' : ' big'}" id="quick"><span>Play now against 3 bots${invited || last ? '' : '<small>Starts right away · 2 quick confirmations</small>'}</span></button>
    <button class="go ghost" id="create">Invite friends to a new table</button>
    <details class="have-number"${id && !invited ? ' open' : ''}><summary>Have a game number?</summary>
      <div class="joinrow"><input id="gid" inputmode="numeric" placeholder="Game number" value="${esc(id)}" aria-label="Game number"><button class="chip" id="join">Join</button><button class="chip" id="watch">Watch</button></div></details>
    ${back}`;
}

function waitingRoom(v: View) {
  const link = `${location.origin}${location.pathname}?game=${v.gameId}`;
  const taken = v.seats.filter((s) => s.name !== 'Open seat').length;
  return `<h2>Table #${esc(v.gameId ?? '')}</h2><p>${taken} of 4 seats taken. Share the link, or fill the empty seats with bots.</p>
  <div class="lobby">${v.seats.map((s, k) => `<div class="${s.name === 'Open seat' ? 'wait' : ''}"><span style="${s.name === 'Open seat' ? '' : 'background:' + SEAT_STYLE[k].css}"></span>${esc(s.name)}<small>${s.name === 'Open seat' ? 'waiting' : s.bot ? 'bot' : 'ready'}</small></div>`).join('')}</div>
  <div class="joinrow"><input readonly value="${esc(link)}" aria-label="Invite link"><button class="chip" id="copy">Copy</button></div>
  <button class="go" id="bots">Start with bots</button><div class="tiny">Only the table's creator can start with bots.</div>`;
}

function propertyButton(plot: number, label: string, empty: string) {
  const art = plot < 0 ? `<i class="deed-stack" aria-hidden="true">${plotArt(1)}</i>` : plotArt(plot);
  return `${art}<span><small>${label}</small><b>${plot < 0 ? empty : NAMES[plot]}</b></span>${icon('arrow')}`;
}

function raidChoices(v: View) {
  const suspects = v.seats.map((seat, k) => k === v.me ? '' :
    `<button type="button" class="suspect" data-who="${k}" aria-pressed="${ui.raidWho === k}" ${ui.raidPlot < 0 ? 'disabled' : ''}>
      <i class="portrait portrait-${k}" aria-hidden="true"></i><b>${esc(seat.name)}</b></button>`).join('');
  return `<button class="target-deed" id="raid-plot" aria-haspopup="dialog" aria-controls="deed-atlas">
    ${propertyButton(ui.raidPlot, 'Target deed', 'Choose a property')}</button>
    <div class="suspect-group" role="group" aria-label="Choose the suspected owner"><small>Suspected owner</small><div class="suspects">${suspects}</div></div>`;
}

function planPanel(v: View) {
  const from = v.pos[v.me],
    mode = ui.mode;
  const title = mode === 'raid' ? 'Call a raid' : mode === 'buy' ? 'Choose a deed' : 'Choose your route';
  const step = lesson !== 'off' && engine?.kind === 'local' ? tutorialStep(lesson, v, ui, walkOnly) : 0;
  const coach = step ? lessonCard(step, v, ui) : '';
  const suggested = step === 2 ? suggestedDeed(v, ui) : undefined;
  const travel = [1, 2, 3]
    .map((n) => {
      const plot = (from + n) % NAMES.length;
      return `<button class="route-pass" data-st="${n}" ${step === 1 && n === 1 ? 'data-guided="true"' : ''} aria-label="Walk ${n} to ${NAMES[plot]}" aria-pressed="${ui.steps === n}">
        <span class="route-stub" aria-hidden="true">${n}</span>${plotArt(plot)}<span class="route-place"><small>${n === 1 ? 'One stop' : n === 2 ? 'Two stops' : 'Three stops'}</small><b>${NAMES[plot]}</b></span></button>`;
    }).join('');
  const deeds = buyable(from).map(({ plot }, index) => {
    const owned = v.mine.includes(plot);
    const unavailable = v.cash !== null && PRICE[plot] > v.cash;
    const status = owned ? 'Your deed' : unavailable ? 'Too costly' : 'Rent ' + RENT[plot];
    return `<button class="hand-card" style="--lean:${(index - 2.5) * 1.8}deg" data-buy="${plot}" ${plot === suggested ? 'data-guided="true"' : ''}
      ${owned || unavailable ? 'disabled' : ''} aria-label="${NAMES[plot]}, ${PRICE[plot]} coins, ${status}" aria-pressed="${ui.buy === plot}">
      <span class="card-price">${icon('coin')}${PRICE[plot]}</span>${plotArt(plot)}
      <b>${NAMES[plot]}</b><small>${status}</small></button>`;
  }).join('');
  const hand = `<div class="card-hand" data-hand="${from}" role="group" aria-label="Available deeds">${deeds}</div>
    <div class="hand-arrows"><button data-slide="-1" aria-label="Previous deeds">‹</button><button data-slide="1" aria-label="Next deeds">›</button></div>`;
  const summary = ui.steps
    ? `Walk to ${NAMES[(from + ui.steps) % NAMES.length]}${ui.buy > 0 ? ' · Try to buy ' + NAMES[ui.buy] + ' for ' + PRICE[ui.buy] : ' · No purchase'}`
    : ui.buy > 0 ? NAMES[ui.buy] + ' selected. Choose where to walk.' : 'Choose a stop in the harbor.';
  return `${coach}<div class="command" data-order="${mode}"><div class="command-title"><i class="piece compass" aria-hidden="true"></i><span class="eyebrow">Your turn · ${NAMES[from]}</span><h2>${title}</h2></div>
    <div class="orders" role="group" aria-label="Plan an action"><button id="mWalk" aria-pressed="${mode === 'move'}">${icon('walk')}Walk</button><button id="mBuy" aria-pressed="${mode === 'buy'}">${icon('seal')}Buy</button><button id="mRaid" aria-pressed="${mode === 'raid'}" ${v.raidUsed || !engine!.canRaid ? 'disabled' : ''}>${icon('flag')}${v.raidUsed ? 'Raid used' : 'Raid'}</button></div>
    <div class="choices ${mode}">${mode === 'move' ? travel : mode === 'buy' ? hand : raidChoices(v)}</div>
    <div class="commit">${mode === 'raid' ? `<button class="seal-action" id="raidGo" ${ui.raidPlot < 1 || ui.raidWho < 0 ? 'disabled' : ''}>${icon('flag')} Raid · ${RAID_FEE} ${icon('coin')}</button>` : mode === 'buy' && !ui.steps ? `<button class="seal-action" id="pick-route"><i class="piece compass" aria-hidden="true"></i>Pick a route</button>` : `<button class="seal-action" id="seal" ${step === 3 ? 'data-guided="true"' : ''} ${!ui.steps || submitting ? 'disabled' : ''}><i class="piece wax" aria-hidden="true"></i>Seal move</button>`}
    <small>${mode === 'raid' ? (ui.raidWho >= 0 ? esc(v.seats[ui.raidWho].name) + ' · ' + NAMES[ui.raidPlot] + '. ' : '') + 'A miss costs up to 150 extra coins.' : summary}</small></div></div>
    ${engine!.kind === 'chain' ? `<small class="chain-note">${viaEmail ? 'Your game wallet signs the encrypted move for you.' : 'MetaMask asks you to approve the encrypted move.'}</small>` : ''}`;
}

/** On chain: after round 6 someone has to score each seat, reveal, then finalize with the decryption proof. */
function scoringPanel(v: View) {
  const e = v.ending ?? { scored: 0, revealed: false };
  const scored = [0, 1, 2, 3].filter((s) => e.scored & (1 << s)).length;
  const step = !e.revealed && scored < 4 ? `${scored} of 4 scores sealed` : !e.revealed ? 'Scores sealed · ready to reveal' : 'Map revealed · awaiting proof';
  const txs = 4 - scored + (e.revealed ? 0 : 1) + 1;
  return `<h2>Final round over</h2><p>Every seat’s worth is added up under encryption, then the scores and deeds are opened with Zama’s decryption proof. Anyone at the table can do it.</p>
    <p class="tiny">${step}</p>
    ${engine?.settle ? `<button class="go" id="settle">Reveal the map</button><div class="tiny">Your wallet will ask for up to ${txs} transaction${txs === 1 ? '' : 's'}. This page also checks every few seconds in case someone else does it.</div>` : ''}`;
}

function endPanel(v: View) {
  const f = v.final!;
  const sc = v.seats
    .map((s, k) => {
      const own = f.owner.flatMap((o, i) => (o === k && i > 0 ? [i] : []));
      return { k, s, own, val: f.score[k] };
    })
    .sort((a, b) => b.val - a.val);
  const tied = sc.filter((x) => x.val === sc[0].val).length > 1;
  return `<header class="result-head"><i class="piece trophy" aria-hidden="true"></i><span class="eyebrow">Final tally</span><h2>${tied ? 'A shared victory' : sc[0].k === v.me ? 'Your empire wins!' : esc(sc[0].s.name) + ' wins the harbor'}</h2></header>
  <div class="lead">${sc.map((x) => `<div><i class="portrait portrait-${x.k}" aria-hidden="true"></i><span>${sc.findIndex(entry => entry.val === x.val) + 1}. ${esc(x.s.name)}<small>${x.own.length ? x.own.length + (x.own.length === 1 ? ' plot · ' : ' plots · ') + x.own.map(i => NAMES[i]).join(', ') : 'No properties'}</small></span><b>${fmt(x.val)}</b></div>`).join('')}</div>
  <button class="go" id="again">Play again</button><div class="tiny">Final worth includes cash, plot prices and vaults.${
    engine?.kind === 'chain' ? ' Decrypted on chain and checked against Zama’s proof; cash and vaults stay sealed.' : ''
  }</div>`;
}

// ---------- input ----------

function on(id: string, fn: () => void) {
  const el = $(id);
  if (el) el.onclick = fn;
}

function bind() {
  on('back', showHome);
  on('lesson-route', () => $('mWalk')?.click());
  on('lesson-buy', () => $('mBuy')?.click());
  on('lesson-walk', () => { walkOnly = true; ui.mode = 'move'; render(); $('seal')?.focus({preventScroll:true}); });
  on('lesson-receipt', () => {
    openLedger();
    selectLeaf('receipts');
    ledger.querySelector<HTMLButtonElement>('[data-leaf="receipts"]')?.focus();
  });
  on('skip-guide', () => {
    finishGuide();
    render();
  });
  on('raid-plot', () => openPropertyPicker(view(), 'raid', ui.raidPlot, tapPlot));
  on('connect', () =>
    guard('Connecting wallet…', async () => {
      const { connectWallet } = await import('./engine/chain');
      wallet = await connectWallet();
      await topUp();
    }),
  );
  on('signin', () =>
    guard('Signing in…', async () => {
      const w3a = await import('./chain/web3auth');
      await finishSignIn(await w3a.signIn());
    }),
  );
  on('faucet', () => guard('Sending you free Sepolia ETH…', topUp));
  on('create', () =>
    guard('Creating a table…', async () => {
      await needFunds();
      const { ChainEngine, createGame } = await import('./engine/chain');
      const id = await createGame(wallet!);
      rememberTable(id);
      attach(await ChainEngine.open(wallet!, id));
    }),
  );
  on('join', () => openTable(true));
  on('recheck', () => guard('Checking your balance…', readFunds));
  on('join-invite', () => {
    const gid = $('gid') as HTMLInputElement | null;
    if (gid) gid.value = new URLSearchParams(location.search).get('game') ?? '';
    openTable(true);
  });
  on('quick', () =>
    guard('Setting up your table…', async () => {
      await needFunds();
      const { ChainEngine, createGame, fillWithBots } = await import('./engine/chain');
      noteProgress('Creating the table (1 of 2)…');
      const id = await createGame(wallet!);
      rememberTable(id);
      noteProgress('Seating three bots (2 of 2)…');
      await fillWithBots(wallet!, id);
      attach(await ChainEngine.open(wallet!, id));
    }),
  );
  on('continue', () => {
    const gid = $('gid') as HTMLInputElement | null;
    if (gid) gid.value = lastTable();
    openTable(false);
  });
  on('watch', () => openTable(false));
  on(
    'copy',
    () =>
      void navigator.clipboard
        ?.writeText((panel.querySelector('input[readonly]') as HTMLInputElement).value)
        .then(() => toast('Invite link copied', 'Send it to up to 3 friends')),
  );
  on('bots', () =>
    guard('Seating bots…', async () => {
      const { fillWithBots } = await import('./engine/chain');
      return fillWithBots(wallet!, view().gameId!);
    }),
  );

  panel.querySelectorAll<HTMLButtonElement>('[data-st]').forEach((button) => {
    button.onclick = () => chooseDistance(Number(button.dataset.st));
  });
  on('pick-route', () => $('mWalk')?.click());
  panel.querySelectorAll<HTMLButtonElement>('[data-slide]').forEach(button => {
    button.onclick = () => {
      const hand = panel.querySelector<HTMLElement>('.card-hand')!;
      hand.scrollBy({ left: Number(button.dataset.slide) * hand.clientWidth * 0.75, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    };
  });
  on('mWalk', () => {
    ui.mode = 'move';
    render();
  });
  on('mBuy', () => {
    ui.mode = 'buy';
    render();
  });
  on('mRaid', () => {
    ui.mode = 'raid';
    render();
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach(
    (b) =>
      (b.onclick = () => {
        const i = +b.dataset.buy!;
        ui.buy = ui.buy === i ? -1 : i;
        if (ui.buy >= 0) {
          chime([392, 494]);
          world?.inspect(i);
        }
        render();
      }),
  );
  panel
    .querySelectorAll<HTMLButtonElement>('[data-who]')
    .forEach((button) => {
      button.onclick = () => {
        ui.raidWho = Number(button.dataset.who);
        chime([330, 440]);
        render();
      };
    });
  on('raidGo', async () => {
    const { raidPlot, raidWho } = ui;
    startWork('Raiding…');
    render();
    await engine!.raid(raidPlot, raidWho);
    busy = '';
    ui.mode = 'move';
    ui.raidPlot = -1;
    ui.raidWho = -1;
    render();
  });
  on('seal', sealMove);
  on('skip-seat', () => guard('Skipping the idle seat…', () => engine!.skip!()));
  on('settle', () => guard('Revealing the map…', () => engine!.settle!()));
  on('again', () => {
    const practice = engine?.kind === 'local';
    engine?.dispose();
    engine = null;
    history.replaceState(null, '', location.pathname);
    if (!practice) try { localStorage.removeItem('se.lastTable'); } catch { /* private mode */ }
    world?.reset();
    clearFeed();
    $('toasts')!.replaceChildren();
    resetPick();
    inspect = -1;
    lastReceipt = '';
    if (practice) void startPractice();
    else showHome();
  });
}

async function guard(label: string, fn: () => Promise<unknown>) {
  startWork(label);
  homeMsg = '';
  render();
  try {
    await fn();
  } catch (err) {
    const e = err as { shortMessage?: string; message?: string; code?: string };
    homeMsg =
      e.code === 'ACTION_REJECTED' ? 'You rejected the request in your wallet.' : (e.shortMessage ?? e.message ?? String(err));
    if (engine) toast(homeMsg, 'Nothing changed', 'down');
  }
  busy = '';
  render();
}

/** Connect a Web3Auth wallet, then top it up from the game's faucet if it is nearly empty. */
async function finishSignIn(provider: import('ethers').Eip1193Provider) {
  const { connectWallet } = await import('./engine/chain');
  wallet = await connectWallet(provider);
  viaEmail = true;
  await topUp();
}

/** Read the wallet's balance: sets lowFunds and the shown amount. */
async function readFunds() {
  if (!wallet) return;
  const wei = await wallet.provider.getBalance(wallet.address);
  lowFunds = wei < MIN_ETH;
  ethBalance = (Number(wei / 10_000_000_000_000n) / 100_000).toFixed(4).replace(/\.?0+$/, '') || '0';
}

/** Ask the faucet for test ETH when the wallet is nearly empty; keep any refusal on screen with a retry button. */
async function topUp() {
  const w = wallet;
  if (!w) return;
  await readFunds();
  if (!lowFunds || !viaEmail) return;
  startWork('Sending you free Sepolia ETH…');
  render();
  try {
    const w3a = await import('./chain/web3auth');
    const amount = await w3a.claimTestEth(w.address, (hash) => w.provider.waitForTransaction(hash));
    if (amount) toast(`${amount} Sepolia ETH received`, 'Free test ETH from the game, enough for several games');
    faucetMsg = '';
  } catch (err) {
    faucetMsg = 'Free test ETH did not arrive: ' + (err as Error).message;
  }
  await readFunds();
  if (lowFunds && !faucetMsg) faucetMsg = 'Free test ETH did not arrive yet. Try again in a moment.';
}

/** Every move costs gas: say so plainly instead of the wallet's "insufficient funds". */
async function needFunds() {
  if (!wallet) return;
  await readFunds();
  if (lowFunds && viaEmail) await topUp(); // claim it on the way instead of sending the player back
  if (lowFunds)
    throw new Error(
      viaEmail
        ? 'This wallet has no Sepolia ETH yet. Press "Get free test ETH" first.'
        : 'This wallet has no Sepolia ETH. Get some from a Sepolia faucet, or sign in with email to get it free.',
    );
}

/** The last online table this browser played at, so a refresh (or a later visit) can go straight back to it. */
const LAST_TABLE = 'se.lastTable';
function rememberTable(id: string | number) {
  history.replaceState(null, '', `?game=${id}`);
  try { localStorage.setItem(LAST_TABLE, String(id)); } catch { /* private mode */ }
}
function lastTable() {
  const fromUrl = new URLSearchParams(location.search).get('game');
  if (fromUrl && /^\d+$/.test(fromUrl)) return fromUrl;
  try { return localStorage.getItem(LAST_TABLE) ?? ''; } catch { return ''; }
}

/** Reopen the table in the address bar (or the last one played) once a wallet is connected. */
async function reopenTable() {
  const id = new URLSearchParams(location.search).get('game');
  if (!wallet || engine || !id || !/^\d+$/.test(id)) return;
  atHome = false;
  await guard(`Reopening game #${id}…`, async () => {
    const { ChainEngine } = await import('./engine/chain');
    rememberTable(id);
    attach(await ChainEngine.open(wallet!, id));
  });
}

/** MetaMask already approved this site: reconnect without a prompt and go back to the table. */
async function resumeMetaMask() {
  const accounts = (await window.ethereum?.request({ method: 'eth_accounts' }).catch(() => [])) as string[] | undefined;
  if (!accounts?.length || wallet) return;
  const { connectWallet } = await import('./engine/chain');
  wallet = await connectWallet().catch(() => null);
  if (wallet) await readFunds().catch(() => undefined);
  if (wallet) await reopenTable();
  render();
}

/** Back from a redirect sign-in (phones, blocked pop-ups), or a returning player: pick the session up again. */
async function resumeSignIn() {
  const w3a = await import('./chain/web3auth');
  const provider = await w3a.resume().catch(() => null);
  if (!provider || wallet) return;
  atHome = false;
  await guard('Signing in…', () => finishSignIn(provider));
  await reopenTable();
}

function openTable(joining: boolean) {
  const id = ($('gid') as HTMLInputElement | null)?.value.trim();
  if (!id || !/^\d+$/.test(id)) {
    homeMsg = 'Enter a game number.';
    return render();
  }
  void guard(joining ? 'Joining…' : 'Opening table…', async () => {
    const { ChainEngine, joinGame } = await import('./engine/chain');
    if (joining) {
      await needFunds();
      await joinGame(wallet!, id);
    }
    rememberTable(id);
    attach(await ChainEngine.open(wallet!, id));
  });
}

async function startPractice() {
  atHome = false;
  window.scrollTo(0, 0);
  if (engine) {
    render();
    return;
  }
  lesson = preference('walkthrough') !== 'seen' ? 'planning' : 'off';
  walkOnly = false;
  lessonOutcome = '';
  $('lesson-complete')!.hidden = true;
  inspect = -1;
  lastReceipt = '';
  const e = new LocalEngine();
  attach(e);
  await e.start();
}

async function sealMove() {
  const v = view();
  if (submitting || !myTurn(v) || !ui.steps) return;
  submitting = true;
  const steps = ui.steps;
  const offset = ui.buy > 0 ? (buyable(v.pos[v.me]).find((c) => c.plot === ui.buy)?.offset ?? 0) : 0;
  deedOrigin = ui.buy > 0 ? (panel.querySelector<HTMLElement>('[data-buy="' + ui.buy + '"]') ?? $('seal'))?.getBoundingClientRect() : undefined;
  if (lesson === 'planning' && engine!.kind === 'local') {
    lesson = 'receipt';
    recordingLessonTurn = true;
    lessonOutcome = 'You walked to the ' + NAMES[(v.pos[v.me] + steps) % NAMES.length] + '.';
  }
  startWork(engine!.kind === 'chain' ? 'Sealing your move…' : 'Sealed', engine!.kind === 'chain');
  render();
  chime([196, 294]);
  await flash('Move sealed', '', 'wax');
  if (engine!.kind === 'local') {
    busy = '';
  }
  try {
    await engine!.takeTurn(steps, offset);
  } finally {
    recordingLessonTurn = false;
    submitting = false;
    busy = '';
    busyStage = -1;
    busyAt = 0;
    resetPick();
    render();
  }
}

function chooseDistance(steps: number) {
  ui.steps = steps;
  if (lesson === 'planning' && !walkOnly && ui.buy < 0 && ui.mode === 'move') ui.mode = 'buy';
  chime([349]);
  render();
}

function tapPlot(i: number) {
  const v = view();
  inspect = i;
  const distance = (i - v.pos[v.me] + NAMES.length) % NAMES.length;
  if (myTurn(v) && !submitting && ui.mode === 'move' && distance >= 1 && distance <= 3) {
    chooseDistance(distance);
    return;
  }
  world?.inspect(i);
  if (!myTurn(v) || !i || submitting) {
    render();
    return;
  }
  if (
    ui.mode === 'buy' &&
    (v.cash === null || v.cash >= PRICE[i]) &&
    buyable(v.pos[v.me]).some((c) => c.plot === i) &&
    !v.mine.includes(i)
  ) {
    ui.buy = ui.buy === i ? -1 : i;
    render();
  } else if (ui.mode === 'raid' && !v.mine.includes(i)) {
    if (ui.raidPlot !== i) ui.raidWho = -1;
    ui.raidPlot = i;
    chime([294, 370]);
    render();
  } else render();
}

function startTutorial() {
  ($('book') as HTMLDialogElement).close();
  remember('walkthrough', 'again');
  lesson = 'planning';
  walkOnly = false;
  lessonOutcome = '';
  $('lesson-complete')!.hidden = true;
  if (atHome && !engine) void startPractice();
  else if (engine?.view().phase === 'end') {
    atHome = false;
    render();
    $('again')?.click();
  } else {
    atHome = false;
    render();
  }
}
on('start-tutorial', startTutorial);
on('replay-guide', startTutorial);
on('leave-table', () => {
  $('leave-note')!.textContent =
    engine?.kind === 'local'
      ? 'Leaving ends this practice match.'
      : 'The online table continues. You can reopen it with its game number.';
  ($('leave-dialog') as HTMLDialogElement).showModal();
});
on('exit-table', () => location.assign(location.pathname));
const menu = $('game-menu') as HTMLDialogElement;
const ledger = $('ledger') as HTMLDialogElement;
on('show-menu', () => menu.showModal());
on('resume-menu', () => menu.close());
on('room', () => {
  menu.close();
  showHome();
});
const leafButtons = ledger.querySelectorAll<HTMLButtonElement>('[data-leaf]');
function selectLeaf(key: string) {
  if (key === 'receipts' && lesson === 'receipt' && !submitting) {
    finishGuide();
    const completed = $('lesson-complete')!;
    completed.querySelector('p')!.textContent = lessonOutcome;
    completed.hidden = false;
    chime([392, 494, 587]);
    render();
  }
  for (const button of leafButtons) {
    const active = button.dataset.leaf === key;
    button.setAttribute('aria-pressed', String(active));
    $('leaf-' + button.dataset.leaf)!.hidden = !active;
  }
}
for (const button of leafButtons) {
  button.setAttribute('aria-controls', 'leaf-' + button.dataset.leaf);
  button.onclick = () => selectLeaf(button.dataset.leaf!);
}
function openLedger() {
  selectLeaf('register');
  ledger.showModal();
}
on('lesson-return', () => {
  ledger.close();
  (panel.querySelector<HTMLElement>('[data-st], #again') ?? panel).focus({ preventScroll: true });
});
on('show-ledger', openLedger);
on('menu-ledger', () => {
  menu.close();
  openLedger();
});
on('locate-plot', () => {
  inspect = ledgerPlot(view());
  ledger.close();
  world?.inspect(inspect);
  render();
});
document
  .querySelectorAll<HTMLButtonElement>('[data-dismiss]')
  .forEach((button) => (button.onclick = () => button.closest('dialog')?.close()));
on('show-camera', () => {
  const bar = $('camera-controls')!;
  bar.hidden = !bar.hidden;
  $('show-camera')!.setAttribute('aria-expanded', String(!bar.hidden));
});
const fullscreen = $('fullscreen') as HTMLButtonElement;
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    toast('Full screen is unavailable', 'The harbor is open in this window.');
  }
};
document.addEventListener('fullscreenchange', () => {
  fullscreen.querySelector('span')!.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
});
document.addEventListener('keydown', (e) => {
  if (atHome || e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]'))
    return;
  if (e.key === 'Escape') {
    e.preventDefault();
    menu.showModal();
    return;
  }
  if (e.target instanceof Element && e.target.closest('select,input,textarea,[contenteditable=true]')) return;
  if (/^[1-3]$/.test(e.key) && engine && !submitting && myTurn(view()) && ui.mode === 'move') chooseDistance(Number(e.key));
});
on('practice', startPractice);
on('solo', startPractice);
const tellStory = () => openPrologue((mode) => (mode === 'online' ? $('toChain')!.click() : void startPractice()));
on('story', tellStory);
// A first visit opens with the story.
if (atHome && !prologueSeen()) tellStory();
on('toChain', () => {
  // Zama's SDK takes ~40 s to start on Sepolia: begin while the player is still in the lobby.
  if (CONTRACT) void import('./chain/fhe').then((m) => m.warmFhe());
  atHome = false;
  render();
  window.scrollTo(0, 0);
});
on('inspect-plot', () => openPropertyPicker(view(), 'ledger', ledgerPlot(view()), (plot) => {
  inspect = plot;
  world?.inspect(plot);
  render();
}));
on('retry-harbor', () => void loadHarbor());
on('camera-home', () => {
  world?.resetCamera();
  inspect = -1;
  render();
});
on('camera-in', () => world?.zoomBy(0.84));
on('camera-out', () => world?.zoomBy(1.18));
on('camera-left', () => world?.rotateBy(-Math.PI / 8));
on('camera-right', () => world?.rotateBy(Math.PI / 8));
document.addEventListener('visibilitychange', () => world?.setActive(!atHome && !document.hidden));
// Resume an invite link once a wallet is connected.
render();
if (window.ethereum) {
  window.ethereum.on?.('accountsChanged', () => location.reload());
  window.ethereum.on?.('chainChanged', () => location.reload());
}
if (WEB3AUTH_CLIENT_ID && CONTRACT) void resumeSignIn().then(() => { if (!wallet && window.ethereum) return resumeMetaMask(); });
else if (CONTRACT && window.ethereum) void resumeMetaMask();
