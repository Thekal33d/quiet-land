// Background score, made in the browser with Web Audio: a lively harbor dance in 6/8 (A minor) with an
// accordion lead, mandolin, upright bass, frame drum and tambourine. Two sections (A and B) alternate, and the
// lead sits out every other pass so the loop breathes. No audio files to download.

const EIGHTH = 60 / 228; // dotted quarter = 76 bpm, three eighths per beat
const STEPS = 6; // eighths per bar

// [root, third, fifth] as MIDI notes in the bass register.
const CH: Record<string, number[]> = {
  Am: [45, 48, 52], Dm: [50, 53, 57], E: [40, 44, 47], F: [41, 45, 48], G: [43, 47, 50], C: [48, 52, 55],
};
const A_CHORDS = ['Am', 'Am', 'Dm', 'Dm', 'E', 'E', 'Am', 'Am'];
const B_CHORDS = ['F', 'G', 'C', 'Am', 'Dm', 'E', 'Am', 'E'];
// Accordion melody, one MIDI note per eighth (0 = rest, -1 = hold).
const A_TUNE = [
  76, -1, 74, 72, 71, 72,  69, -1, -1, 72, 76, -1,
  77, -1, 76, 74, 72, 74,  77, -1, -1, 81, 77, 74,
  76, -1, 75, 76, 80, -1,  83, -1, 80, 76, 74, 71,
  72, 71, 69, 71, 72, 76,  69, -1, -1, 0, 0, 0,
];
const B_TUNE = [
  77, -1, 81, -1, 79, 77,  79, -1, 83, -1, 81, 79,
  76, -1, 79, -1, 84, -1,  81, -1, 79, 77, 76, 74,
  74, -1, 77, -1, 81, -1,  80, -1, 76, -1, 71, 74,
  72, -1, 76, -1, 81, -1,  80, -1, -1, 76, -1, -1,
];
// Song form: A, B with the lead; then A, B with mandolin only, an octave up.
const FORM: { chords: string[]; tune: number[]; lead: boolean }[] = [
  { chords: A_CHORDS, tune: A_TUNE, lead: true },
  { chords: B_CHORDS, tune: B_TUNE, lead: true },
  { chords: A_CHORDS, tune: A_TUNE, lead: false },
  { chords: B_CHORDS, tune: B_TUNE, lead: true },
];
const BARS = FORM.length * 8;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class HarborMusic {
  private out: GainNode;
  private echo: DelayNode;
  private noise: AudioBuffer;
  private timer = 0;
  private next = 0;
  private step = 0;

  constructor(private ctx: AudioContext) {
    // A compressor lets the mix sit loud without clipping.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(comp).connect(ctx.destination);
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = EIGHTH * 3;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.22;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2600;
    this.echo.connect(tone).connect(feedback).connect(this.echo);
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    tone.connect(wet).connect(this.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** Fade in (or to a new level) and keep the scheduler running. */
  play(level = 0.9) {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(level, t + 2);
    if (this.timer) return;
    this.next = t + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 90);
  }

  stop() {
    if (!this.timer) return;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + 0.6);
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  private schedule() {
    while (this.next < this.ctx.currentTime + 0.3) {
      this.playStep(this.step, this.next);
      this.step = (this.step + 1) % (BARS * STEPS);
      this.next += EIGHTH;
    }
  }

  private playStep(step: number, t: number) {
    const bar = Math.floor(step / STEPS);
    const e = step % STEPS;
    const part = FORM[Math.floor(bar / 8) % FORM.length];
    const [root, third, fifth] = CH[part.chords[bar % 8]];
    const swing = e % 3 === 1 ? 0.012 : 0; // a touch of lilt

    // Bass on beats 1 and 2 (root, then fifth), with a pickup at the end of the bar.
    if (e === 0) this.bass(hz(root - 12), t, EIGHTH * 2.6);
    if (e === 3) this.bass(hz(fifth - 12), t, EIGHTH * 2.4);
    if (e === 5 && bar % 2 === 1) this.bass(hz(third - 12), t, EIGHTH * 0.9, 0.6);

    // Mandolin: a rolling broken chord, tremolo on the downbeat.
    const roll = [root + 24, fifth + 12, root + 24 + 12, third + 24, fifth + 24, root + 36];
    const lift = part.lead ? 0 : 12;
    this.pluck(hz(roll[e] + lift - 12), t + swing, e === 0 ? 0.16 : 0.11);
    if (e === 0) for (let k = 1; k < 4; k++) this.pluck(hz(roll[0] + lift - 12), t + k * EIGHTH * 0.25, 0.07);

    // Frame drum on 1 and 4, tambourine on the off-beats.
    if (e === 0) this.drum(t, 1);
    if (e === 3) this.drum(t, 0.7);
    if (e === 2 || e === 5) this.jingle(t, 0.5);
    if (e === 1 || e === 4) this.jingle(t + swing, 0.25);

    // Accordion lead.
    if (part.lead) {
      const note = part.tune[(bar % 8) * STEPS + e];
      if (note > 0) {
        let len = 1;
        while (part.tune[(bar % 8) * STEPS + e + len] === -1) len++;
        this.squeeze(hz(note), t, EIGHTH * len * 0.95);
      }
    }
  }

  private pluck(f: number, t: number, peak: number) {
    const c = this.ctx;
    const g = c.createGain();
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4200, t);
    filter.frequency.exponentialRampToValueAtTime(700, t + 0.35);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    filter.connect(g);
    g.connect(this.out);
    g.connect(this.echo);
    for (const [type, detune] of [['triangle', -7], ['sawtooth', 7]] as const) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = detune;
      const level = c.createGain();
      level.gain.value = type === 'sawtooth' ? 0.35 : 1;
      o.connect(level).connect(filter);
      o.start(t);
      o.stop(t + 0.6);
    }
  }

  /** Accordion: detuned reeds through a warm filter, with bellows swell and vibrato. */
  private squeeze(f: number, t: number, len: number) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.03);
    g.gain.setValueAtTime(0.11, t + Math.max(0.04, len - 0.06));
    g.gain.linearRampToValueAtTime(0.0001, t + len + 0.04);
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2400;
    filter.Q.value = 1.2;
    filter.connect(g);
    g.connect(this.out);
    g.connect(this.echo);
    const vib = c.createOscillator();
    const vibDepth = c.createGain();
    vib.frequency.value = 5.5;
    vibDepth.gain.value = 6;
    vib.connect(vibDepth);
    for (const detune of [-9, 0, 9]) {
      const o = c.createOscillator();
      o.type = detune === 0 ? 'square' : 'sawtooth';
      o.frequency.value = f;
      o.detune.value = detune;
      vibDepth.connect(o.detune);
      const level = c.createGain();
      level.gain.value = detune === 0 ? 0.25 : 0.4;
      o.connect(level).connect(filter);
      o.start(t);
      o.stop(t + len + 0.08);
    }
    vib.start(t);
    vib.stop(t + len + 0.08);
  }

  private bass(f: number, t: number, len: number, peak = 1) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    o.type = 'triangle';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.42 * peak, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(filter).connect(g).connect(this.out);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  /** Frame drum: a short pitched thump. */
  private drum(t: number, peak: number) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(58, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.32);
  }

  /** Tambourine: a bright burst of filtered noise. */
  private jingle(t: number, peak: number) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16 * peak, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    src.connect(hp).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.3, 0.13);
  }
}
