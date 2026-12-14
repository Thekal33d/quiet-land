// Background score, made in the browser with Web Audio: a slow harbor waltz on a plucked lute, a soft pad and a
// low bass, in D dorian. No audio files to download. A look-ahead scheduler queues notes a little ahead of time.

const BPM = 78;
const BEAT = 60 / BPM;
const BAR = BEAT * 3; // 3/4 time

// Chords (MIDI notes) for a 16-bar loop: i – VII – VI – VII, then i – iv – VII – i.
const CHORDS: number[][] = [
  [50, 57, 62, 65], [48, 55, 60, 64], [46, 53, 58, 62], [48, 55, 60, 64],
  [50, 57, 62, 65], [48, 55, 60, 64], [46, 53, 58, 65], [45, 52, 57, 61],
  [50, 57, 62, 65], [43, 55, 58, 62], [48, 55, 60, 64], [50, 57, 62, 65],
  [46, 53, 58, 62], [43, 50, 58, 62], [45, 52, 57, 61], [50, 57, 62, 65],
];
// A wandering melody over the chords (MIDI, 0 = rest), one entry per beat.
const MELODY = [
  74, 0, 72, 69, 0, 0, 72, 0, 74, 76, 0, 72,
  74, 0, 77, 76, 74, 72, 69, 0, 0, 67, 69, 0,
  74, 0, 72, 69, 0, 72, 72, 74, 76, 77, 0, 76,
  74, 0, 0, 72, 74, 0, 69, 0, 67, 69, 0, 0,
];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class HarborMusic {
  private out: GainNode;
  private echo: DelayNode;
  private timer = 0;
  private next = 0; // audio time of the next beat
  private beat = 0;

  constructor(private ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    // A soft echo gives the stone-harbor room.
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = BEAT * 0.75;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2200;
    this.echo.connect(tone).connect(feedback).connect(this.echo);
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    tone.connect(wet).connect(this.out);
    this.out.connect(ctx.destination);
  }

  get playing() {
    return this.timer !== 0;
  }

  /** Fade in (or to a new level) and keep the scheduler running. */
  play(level = 0.11) {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(level, t + 2.5);
    if (this.timer) return;
    this.next = t + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 100);
  }

  stop() {
    if (!this.timer) return;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + 0.8);
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  private schedule() {
    while (this.next < this.ctx.currentTime + 0.35) {
      this.playBeat(this.beat, this.next);
      this.beat = (this.beat + 1) % (CHORDS.length * 3);
      this.next += BEAT;
    }
  }

  private playBeat(beat: number, t: number) {
    const bar = Math.floor(beat / 3);
    const inBar = beat % 3;
    const chord = CHORDS[bar];
    if (inBar === 0) {
      this.bass(hz(chord[0] - 12), t, BAR * 0.95);
      this.pad(chord.slice(1).map(hz), t, BAR * 1.02);
    }
    // Lute: a broken chord, root-fifth-third, on each beat.
    const arp = [chord[1], chord[2], chord[3]][inBar] + 12;
    this.pluck(hz(arp), t, 0.05);
    if (inBar === 2) this.pluck(hz(chord[2] + 12), t + BEAT / 2, 0.035);
    const m = MELODY[beat % MELODY.length];
    if (m && bar % 8 >= 2) this.pluck(hz(m), t + 0.01, 0.07, true);
  }

  private pluck(f: number, t: number, peak: number, lead = false) {
    const c = this.ctx;
    const g = c.createGain();
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lead ? 3200 : 2400, t);
    filter.frequency.exponentialRampToValueAtTime(500, t + 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (lead ? 1.3 : 0.9));
    filter.connect(g);
    g.connect(this.out);
    g.connect(this.echo);
    for (const detune of [-5, 5]) {
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(filter);
      o.start(t);
      o.stop(t + 1.4);
    }
  }

  private pad(freqs: number[], t: number, len: number) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.022, t + len * 0.4);
    g.gain.linearRampToValueAtTime(0.0001, t + len);
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.connect(g).connect(this.out);
    for (const f of freqs) {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(filter);
      o.start(t);
      o.stop(t + len + 0.05);
    }
  }

  private bass(f: number, t: number, len: number) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + len + 0.05);
  }
}
