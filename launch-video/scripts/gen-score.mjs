// Synthesizes the trailer score (no samples, no licences): booms, braams, ticks, risers and a
// pulsing bass, all placed on the same beat times the video cuts on (src/timeline.ts mirrors them).
// Run: node scripts/gen-score.mjs  → public/audio/score.wav
import { writeFileSync, mkdirSync } from 'node:fs';

const SR = 44100;
const DURATION = 62;
const N = SR * DURATION;
const L = new Float32Array(N);
const R = new Float32Array(N);
const send = new Float32Array(N); // reverb send (mono)

let seed = 1234567;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;

function add(i, v, pan = 0, rev = 0.25) {
  if (i < 0 || i >= N) return;
  L[i] += v * (1 - Math.max(0, pan));
  R[i] += v * (1 + Math.min(0, pan));
  send[i] += v * rev;
}

// Deep cinematic boom: pitch-dropping sine + sub + noise crack.
function boom(t, g = 1, rev = 0.5) {
  const s = Math.floor(t * SR), len = SR * 2.6;
  let ph = 0, lp = 0;
  for (let k = 0; k < len; k++) {
    const x = k / SR;
    const f = 32 + 90 * Math.exp(-x * 9);
    ph += (2 * Math.PI * f) / SR;
    const body = Math.sin(ph) * Math.exp(-x * 1.6);
    lp += 0.08 * (rnd() - lp);
    const crack = lp * 3 * Math.exp(-x * 14) + rnd() * 0.35 * Math.exp(-x * 40);
    add(s + k, g * (body * 0.95 + crack * 0.5), 0, rev);
  }
}

// Braam: detuned saw stack through a swelling low-pass.
function braam(t, dur, g = 0.5, root = 55) {
  const s = Math.floor(t * SR), len = Math.floor(SR * dur);
  const voices = [root, root * 1.005, root * 0.995, root * 1.5, root * 2.002, root * 0.5];
  const ph = voices.map(() => Math.random());
  let y1 = 0, y2 = 0;
  for (let k = 0; k < len; k++) {
    const x = k / SR;
    const env = Math.min(1, x / 0.06) * Math.exp(-x * (2.2 / dur)) * Math.min(1, (len - k) / (SR * 0.3));
    let v = 0;
    voices.forEach((f, j) => {
      ph[j] = (ph[j] + f / SR) % 1;
      v += (ph[j] * 2 - 1) * (j === 5 ? 1.2 : 0.55);
    });
    const cut = 0.02 + 0.12 * Math.exp(-x * 1.4);
    y1 += cut * (v - y1);
    y2 += cut * (y1 - y2);
    add(s + k, g * y2 * env * 0.55, Math.sin(k / 9000) * 0.2, 0.45);
  }
}

// Clock tick: two-part wooden click.
function tick(t, g = 0.35, high = true) {
  const s = Math.floor(t * SR);
  for (let k = 0; k < SR * 0.05; k++) {
    const x = k / SR;
    const v = Math.sin(2 * Math.PI * (high ? 3100 : 2300) * x) * Math.exp(-x * 220) + rnd() * 0.3 * Math.exp(-x * 400);
    add(s + k, g * v, high ? 0.25 : -0.25, 0.3);
  }
}

// Noise + pitch riser into a hit.
function riser(t0, t1, g = 0.35) {
  const s = Math.floor(t0 * SR), len = Math.floor((t1 - t0) * SR);
  let bp = 0, lp = 0, ph = 0;
  for (let k = 0; k < len; k++) {
    const p = k / len;
    const c = 0.01 + 0.35 * p * p;
    lp += c * (rnd() - lp);
    bp += c * (lp - bp);
    ph += (2 * Math.PI * (120 + 900 * p * p)) / SR;
    const v = ((lp - bp) * 2.5 + Math.sin(ph) * 0.18) * p * p;
    add(s + k, g * v, Math.sin(p * 20) * 0.5, 0.5);
  }
}

// Whoosh for slide-ins.
function whoosh(t, dur = 0.45, g = 0.25) {
  const s = Math.floor(t * SR), len = Math.floor(dur * SR);
  let lp = 0;
  for (let k = 0; k < len; k++) {
    const p = k / len;
    lp += (0.04 + 0.3 * Math.sin(Math.PI * p)) * (rnd() - lp);
    add(s + k, g * lp * Math.sin(Math.PI * p) ** 2 * 2, (p - 0.5) * 1.6, 0.3);
  }
}

// Taiko-ish drum.
function drum(t, g = 0.6, f0 = 95) {
  const s = Math.floor(t * SR);
  let ph = 0;
  for (let k = 0; k < SR * 0.7; k++) {
    const x = k / SR;
    ph += (2 * Math.PI * (f0 * (1 + 0.6 * Math.exp(-x * 30)))) / SR;
    const v = Math.sin(ph) * Math.exp(-x * 6) + rnd() * 0.25 * Math.exp(-x * 60);
    add(s + k, g * v, 0, 0.35);
  }
}

function hat(t, g = 0.08) {
  const s = Math.floor(t * SR);
  let prev = 0;
  for (let k = 0; k < SR * 0.04; k++) {
    const n = rnd();
    add(s + k, g * (n - prev) * Math.exp(-(k / SR) * 120), 0.35, 0.1);
    prev = n;
  }
}

// Pulsing filtered-saw bass note.
function bass(t, f, dur, g = 0.22) {
  const s = Math.floor(t * SR), len = Math.floor(dur * SR);
  let ph = 0, y = 0;
  for (let k = 0; k < len; k++) {
    const x = k / SR;
    ph = (ph + f / SR) % 1;
    const saw = ph * 2 - 1 + 0.5 * Math.sin(2 * Math.PI * ph * 0.5);
    y += (0.03 + 0.1 * Math.exp(-x * 18)) * (saw - y);
    add(s + k, g * y * Math.exp(-x * 5) * Math.min(1, (len - k) / 200), 0, 0.12);
  }
}

// Low sustained pad (D minor), with slow tremolo.
function pad(t0, t1, freqs, g = 0.05) {
  const s = Math.floor(t0 * SR), len = Math.floor((t1 - t0) * SR);
  const ph = freqs.map(() => 0);
  for (let k = 0; k < len; k++) {
    const p = k / len;
    const env = Math.min(1, p * 6) * Math.min(1, (1 - p) * 6);
    let v = 0;
    freqs.forEach((f, j) => { ph[j] += (2 * Math.PI * f) / SR; v += Math.sin(ph[j]) + 0.3 * Math.sin(ph[j] * 2.003); });
    add(s + k, g * v * env * (0.8 + 0.2 * Math.sin(k / 6000)), 0, 0.5);
  }
}

// Shimmering bell for the logo / reveals.
function bell(t, f, g = 0.12, pan = 0) {
  const s = Math.floor(t * SR);
  for (let k = 0; k < SR * 3; k++) {
    const x = k / SR;
    const v = Math.sin(2 * Math.PI * f * x) * Math.exp(-x * 1.5) + 0.4 * Math.sin(2 * Math.PI * f * 2.76 * x) * Math.exp(-x * 3.5) + 0.2 * Math.sin(2 * Math.PI * f * 5.4 * x) * Math.exp(-x * 6);
    add(s + k, g * v, pan, 0.6);
  }
}

// Seal stamp: thud + wet press.
function stamp(t, g = 0.9) {
  boom(t, g * 0.8, 0.4);
  const s = Math.floor(t * SR);
  let lp = 0;
  for (let k = 0; k < SR * 0.25; k++) {
    lp += 0.2 * (rnd() - lp);
    add(s + k, g * lp * 1.4 * Math.exp(-(k / SR) * 25), 0, 0.2);
  }
}

// ── Score, on the timeline ──────────────────────────────────────────────
const D = 73.42, F = 87.31, C = 65.41, Bb = 58.27, A = 55;

// S1 cold open: clock ticks, faint pad.
for (let t = 0.2; t < 4; t += 0.5) tick(t, 0.32, Math.round(t * 2) % 2 === 0);
pad(0, 12.6, [D / 2, D, A * 2 * 0.75 * 2 / 1.5], 0.035);
riser(2.4, 4.0, 0.3);
// S2 harbor
boom(4.0, 0.9); bell(4.05, 587, 0.08, -0.3); bell(4.6, 880, 0.05, 0.3);
for (let t = 4.5; t < 8.5; t += 0.5) tick(t, 0.16, Math.round(t * 2) % 2 === 0);
// S3 portraits
[8.5, 9.4, 10.3, 11.2].forEach((t, i) => { whoosh(t - 0.3, 0.35, 0.2); drum(t, 0.65, 90 - i * 6); });
braam(11.6, 1.2, 0.35, 55);
// S4 deed + wax seal
whoosh(12.4, 0.5, 0.2); riser(12.5, 13.2, 0.28); stamp(13.2, 1.0); bell(13.25, 440, 0.06);
for (let t = 13.5; t < 16; t += 0.5) tick(t, 0.14, Math.round(t * 2) % 2 === 0);
// S5 sixteen buildings
for (let i = 0; i < 16; i++) tick(16 + i * 0.125, 0.22, i % 2 === 0);
riser(17.2, 19.0, 0.4);
// S6 BUY IN SECRET
boom(19, 1.0); braam(19, 2.4, 0.55, A);
// Pulse bed 19.5 → 47 at 120bpm (8th notes = 0.25s)
const prog = [D, D, D, F, D, D, C, D, Bb, Bb, Bb, C, A, A, C, A];
for (let t = 19.5, i = 0; t < 47; t += 0.25, i++) {
  if ((t > 26.8 && t < 27.6) || (t > 37.8 && t < 38.6)) continue;
  const intensity = t < 33 ? 0.17 : t < 38 ? 0.24 : 0.2;
  bass(t, prog[Math.floor(i / 2) % prog.length], 0.22, intensity);
  if (t > 21.5) hat(t + 0.125, t > 33 ? 0.11 : 0.06);
  if (t > 21.5 && i % 4 === 0) drum(t, t > 33 ? 0.45 : 0.25, 70);
}
// S7 gameplay callouts
whoosh(21.3, 0.4); drum(21.5, 0.7); drum(23.3, 0.7); stamp(25.0, 0.8);
// S8 UNMASK YOUR RIVALS
riser(25.6, 27.0, 0.4); boom(27, 1.0); braam(27, 2.2, 0.6, Bb);
// S9 raid
drum(29, 0.7); whoosh(30.6, 0.4); boom(31.2, 0.85); braam(31.2, 1.5, 0.35, A * 2);
// S10 montage: hits every 0.5 then 0.25
for (let t = 33; t < 36; t += 0.5) drum(t, 0.75, 85);
for (let t = 36; t < 37.75; t += 0.25) drum(t, 0.6, 100);
riser(35.5, 38, 0.5);
// S11 FHE
boom(38, 1.0); pad(38, 43, [D, F, A * 2], 0.04);
for (let t = 38.25; t < 43; t += 0.125) tick(t, 0.06, true);
bell(39.5, 1174, 0.05, 0.4); bell(41, 1318, 0.05, -0.4); stamp(42, 0.6);
// S12 4 / 6 / 1
boom(43, 0.9); boom(44.2, 0.95); boom(45.4, 1.1); braam(45.4, 1.6, 0.55, D / 2 * 2);
riser(45.6, 47, 0.45);
// S13 Trust no one: silence + single tick
tick(47.4, 0.4); tick(47.9, 0.4, false);
// S14 logo
boom(48.5, 1.25, 0.7); braam(48.5, 4.5, 0.7, D / 2 * 1.5);
[587, 740, 880, 1174].forEach((f, i) => bell(48.7 + i * 0.18, f, 0.07, (i - 1.5) * 0.3));
pad(49, 62, [D / 2, D, A, F * 2], 0.05);
for (let t = 50; t < 56; t += 0.5) drum(t, t % 1 === 0 ? 0.35 : 0.2, 65);
// S15 CTA
riser(55, 56, 0.35); boom(56, 1.0); bell(56.05, 587, 0.08); bell(56.3, 880, 0.06);
boom(60.2, 0.6, 0.8); tick(61, 0.2);

// ── Reverb (Schroeder) ──────────────────────────────────────────────────
function comb(input, delay, fb) {
  const out = new Float32Array(N), buf = new Float32Array(delay);
  let idx = 0, lp = 0;
  for (let i = 0; i < N; i++) {
    const y = buf[idx];
    lp = y * 0.7 + lp * 0.3;
    buf[idx] = input[i] + lp * fb;
    out[i] = y;
    idx = (idx + 1) % delay;
  }
  return out;
}
function allpass(input, delay, g = 0.5) {
  const out = new Float32Array(N), buf = new Float32Array(delay);
  let idx = 0;
  for (let i = 0; i < N; i++) {
    const b = buf[idx];
    const y = -input[i] + b;
    buf[idx] = input[i] + b * g;
    out[i] = y;
    idx = (idx + 1) % delay;
  }
  return out;
}
const wetL = new Float32Array(N), wetR = new Float32Array(N);
[[1557, 1617], [1617, 1557], [1491, 1422], [1422, 1491], [1277, 1356], [1356, 1277]].forEach(([a, b]) => {
  const cl = comb(send, a * 2, 0.86), cr = comb(send, b * 2, 0.86);
  for (let i = 0; i < N; i++) { wetL[i] += cl[i]; wetR[i] += cr[i]; }
});
const fl = allpass(allpass(wetL, 225), 556), fr = allpass(allpass(wetR, 341), 441);

// ── Mix, soft clip, fade, write WAV ──────────────────────────────────────
const out = Buffer.alloc(44 + N * 4);
let peak = 0;
const mixL = new Float32Array(N), mixR = new Float32Array(N);
for (let i = 0; i < N; i++) {
  mixL[i] = L[i] + fl[i] * 0.05;
  mixR[i] = R[i] + fr[i] * 0.05;
  peak = Math.max(peak, Math.abs(mixL[i]), Math.abs(mixR[i]));
}
const norm = 1.25 / peak;
const fadeOut = SR * 1.2;
for (let i = 0; i < N; i++) {
  const fade = Math.min(1, (N - i) / fadeOut);
  const l = Math.tanh(mixL[i] * norm) * 0.95 * fade;
  const r = Math.tanh(mixR[i] * norm) * 0.95 * fade;
  out.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
  out.writeInt16LE(Math.round(r * 32767), 46 + i * 4);
}
out.write('RIFF', 0); out.writeUInt32LE(36 + N * 4, 4); out.write('WAVE', 8);
out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22);
out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34);
out.write('data', 36); out.writeUInt32LE(N * 4, 40);
mkdirSync(new URL('../public/audio/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/audio/score.wav', import.meta.url), out);
console.log('score.wav written, peak', peak.toFixed(2));
