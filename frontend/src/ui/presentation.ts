import { animateDemo, guideDemo } from './guide-demos';
import { HarborMusic } from './music';
const shapes: Record<string, string> = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  home: '<path d="m2 11 10-8 10 8M5 9v12h14V9M10 21v-7h4v7"/>',
  walk: '<path d="m3 17 3-1 2-6 5 3 3 2 4 .5V19H3zM9 5l4 2-1 4"/>',
  flag: '<path d="M5 21V3m0 1c4-4 8 4 14 0v9c-6 4-10-4-14 0"/>',
  play: '<path d="m7 4 13 8-13 8z" fill="currentColor" stroke="none"/>',
  book: '<path d="M12 6C9 4 5 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-3-1-7-1-10 1zm0 0v14"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 19v-2a6 6 0 0 1 12 0v2m0-14a3 3 0 0 1 0 6m3 3a5 5 0 0 1 3 5"/>',
  round: '<path d="M4 9a8 8 0 1 1 0 6m0-12v6h6"/><path d="M12 8v5l3 2"/>',
  map: '<path d="m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3zm6-3v15m8-12v15"/>',
  link: '<path d="m10 14 4-4m-6 2-2 2a3 3 0 0 0 4 5l4-4m-4-6 4-4a3 3 0 0 1 5 4l-2 2"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3zm13 0 6 6m0-6-6 6"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  x: '<path d="m6 6 12 12m0-12L6 18"/>',
  seal: '<circle cx="12" cy="10" r="6"/><path d="m8 15-1 6 5-3 5 3-1-6m-7-5 2 2 4-4"/>',
  coin: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6"/><path d="m12 8 2.5 4-2.5 4-2.5-4z"/>',
};
export function icon(name: string) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    shapes[name] +
    '</svg>'
  );
}
const chapters = [
  { tab: 'Walk', title: 'Walk the town', plate: 'walk', piece: 'compass',
    text: 'Choose one, two or three stops along the street. Everyone can see where you land. Pass Town Square to collect 100 coins.',
    example: 'From Town Square, one stop takes you to the Bakery. Two take you to the Docks.' },
  { tab: 'Buy', title: 'Seal a deed', plate: 'deed', piece: 'wax',
    text: 'Before you walk, you may try to buy one of the next six properties from your starting space. Pick its deed and seal your move. The purchase stays secret.',
    example: 'You can walk to the Bakery and buy the Docks. If the Docks are taken or you cannot afford them, you keep your coins.' },
  { tab: 'Rent', title: 'Collect the rent', plate: 'rent', piece: 'coin-pouch',
    text: 'When a rival lands on your property, they pay rent. Open Receipts in the harbor ledger to see the payment. The public journal only records their move.',
    example: 'The Docks charge 80 coins in rent. Check the visit count in the register to see how busy that landing has been.' },
  { tab: 'Raid', title: 'Name the owner', plate: 'deed', piece: 'wax',
    text: 'In practice, you may call one raid per turn. Choose a property, name the rival you suspect, then spend 100 coins to make the accusation.',
    example: 'A correct guess takes the deed and its vault. A wrong guess can cost up to 150 more coins.' },
  { tab: 'Win', title: 'Reveal your empire', plate: 'harbor', piece: 'trophy',
    text: 'After six rounds, every deed opens. Add your remaining coins, the purchase price of each property you own, and the coins in its vault. Highest total wins.',
    example: 'A 260-coin deed with 80 coins in its vault adds 340 to your final worth.' },
];
const book = document.querySelector<HTMLDialogElement>('#book')!;
const chapterIndex = document.getElementById('chapter-index')!;
let page = 0;
let stopDemo = () => {};
function bookPage() {
  const c = chapters[page];
  (document.getElementById('guide-plate') as HTMLImageElement).src = '/art/' + c.plate + '.webp';
  document.getElementById('book-page')!.innerHTML =
    `<h3>${c.title}</h3><p>${c.text}</p>${guideDemo(c.tab)}<aside class="guide-example"><i class="piece ${c.piece}" aria-hidden="true"></i><div><b>At the table</b><p>${c.example}</p></div></aside>`;
  stopDemo();
  stopDemo = animateDemo(document.getElementById('book-page')!);
  chapterIndex.querySelectorAll('button').forEach((button, i) => button.setAttribute('aria-pressed', String(i === page)));
  document.getElementById('page-count')!.textContent = (page + 1) + ' / ' + chapters.length;
  (document.getElementById('prev-page') as HTMLButtonElement).disabled = page === 0;
  document.getElementById('next-page')!.innerHTML = page === chapters.length - 1 ? 'Done' : 'Next ' + icon('arrow');
}
export function openBook(start = 0) {
  page = start;
  bookPage();
  book.showModal();
}
export function preference(key: string) {
  try {
    return localStorage.getItem('quietland.' + key);
  } catch {
    return null;
  }
}
export function remember(key: string, value: string) {
  try {
    localStorage.setItem('quietland.' + key, value);
  } catch {
    /* Storage may be unavailable. */
  }
}
// Sound is on unless the player turned it off. Browsers allow audio only after a first tap or key press.
let sound = preference('sound') !== 'off';
let unlocked = false;
let audio: AudioContext | undefined;
export function chime(notes = [392, 523.25]) {
  if (!sound || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => {});
    notes.forEach((hz, i) => {
      const tone = audio!.createOscillator(),
        gain = audio!.createGain();
      const time = audio!.currentTime + 0.095 * i;
      tone.type = 'sine';
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.exponentialRampToValueAtTime(0.075, time + 0.013);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
      tone.connect(gain).connect(audio!.destination);
      tone.start(time);
      tone.stop(time + 0.25);
    });
  } catch {
    /* Gameplay works without audio output. */
  }
}
export function setupPresentation() {
  chapterIndex.replaceChildren(...chapters.map((chapter, index) => {
    const button = document.createElement('button');
    button.textContent = chapter.tab;
    button.onclick = () => { page = index; bookPage(); };
    return button;
  }));
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon!)));
  document.querySelectorAll<HTMLElement>('[data-rules]').forEach(
    (el) =>
      (el.onclick = () => {
        el.closest('dialog')?.close();
        openBook();
      }),
  );
  document.getElementById('next-page')!.onclick = () => {
    if (page === chapters.length - 1) book.close();
    else {
      page++;
      bookPage();
    }
  };
  document.getElementById('prev-page')!.onclick = () => {
    if (page > 0) {
      page--;
      bookPage();
    }
  };
  document.getElementById('close-book')!.onclick = () => book.close();
  book.addEventListener('close', () => stopDemo());
  book.onclick = (e) => {
    if (e.target === book && (e.offsetX < 0 || e.offsetY < 0 || e.offsetX > book.clientWidth || e.offsetY > book.clientHeight))
      book.close();
  };
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-sound]');
  const syncButtons = () =>
    buttons.forEach((button) => {
      const label = sound ? 'Sound on' : 'Sound off';
      button.innerHTML = icon(sound ? 'sound' : 'mute') + '<span>' + label + '</span>';
      button.setAttribute('aria-pressed', String(sound));
      button.setAttribute('aria-label', label);
    });
  syncButtons();
  buttons.forEach(
    (button) =>
      (button.onclick = () => {
        sound = !sound;
        remember('sound', sound ? 'on' : 'off');
        syncButtons();
        chime();
        syncAmbience();
      }),
  );
  document.addEventListener('visibilitychange', syncAmbience);
  const unlock = () => {
    unlocked = true;
    syncAmbience();
    removeEventListener('pointerdown', unlock, true);
    removeEventListener('keydown', unlock, true);
  };
  addEventListener('pointerdown', unlock, true);
  addEventListener('keydown', unlock, true);
}

// Music plays on the title screen and, a little quieter, at the table. A low surf wash swells with the tide under it.
let inHarbor = false;
let surf: AudioBufferSourceNode | undefined;
let swell: OscillatorNode | undefined;
let music: HarborMusic | undefined;
export function harborAudio(playing: boolean) {
  inHarbor = playing;
  syncAmbience();
}
function syncAmbience() {
  if (!sound || document.hidden || !unlocked || !window.AudioContext) {
    music?.stop();
    surf?.stop();
    swell?.stop();
    surf = undefined;
    swell = undefined;
    return;
  }
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => {});
    music ??= new HarborMusic(audio);
    music.play(inHarbor ? 0.075 : 0.11);
  } catch {
    /* Audio is optional. */
  }
  if (surf || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => {});
    const buffer = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate);
    const noise = buffer.getChannelData(0);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.35;
    const level = audio.createGain();
    level.gain.value = 0.057;
    const tide = audio.createOscillator(),
      depth = audio.createGain();
    tide.frequency.value = 0.14;
    depth.gain.value = 0.031;
    tide.connect(depth).connect(level.gain);
    source.connect(filter).connect(level).connect(audio.destination);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      level.disconnect();
      tide.disconnect();
      depth.disconnect();
    };
    source.start();
    tide.start();
    surf = source;
    swell = tide;
  } catch {
    /* Audio is optional on browsers with output restrictions. */
  }
}
