import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { CREAM, DISPLAY, GOLD, SERIF } from './fonts';
import { FPS, HITS } from './timeline';

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Gold, engraved lettering like the game's title plate. */
export const goldText: React.CSSProperties = {
  fontFamily: DISPLAY,
  fontWeight: 700,
  background: 'linear-gradient(180deg, #fff3cf 0%, #f3d28c 38%, #c8923f 62%, #f7dc9a 100%)',
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
  filter: 'drop-shadow(0 6px 0 #3b2410) drop-shadow(0 18px 40px #000a)',
};

/** Text that slams in from huge and blurred, with a ghost echo. */
export const Slam: React.FC<{ at?: number; children: React.ReactNode; size?: number; style?: React.CSSProperties; from?: number }> = ({ at = 0, children, size = 180, style, from = 2.6 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - at, fps, config: { damping: 14, stiffness: 260, mass: 0.7 } });
  if (frame < at) return null;
  const scale = interpolate(p, [0, 1], [from, 1]);
  const blur = interpolate(p, [0, 0.8], [24, 0], clamp);
  const echo = interpolate(frame - at, [0, 14], [0.55, 0], clamp);
  const echoScale = interpolate(frame - at, [0, 14], [1, 1.35], clamp);
  return (
    <div style={{ position: 'relative', fontSize: size, lineHeight: 1, letterSpacing: '0.04em', textAlign: 'center', ...style }}>
      <div style={{ ...goldText, transform: `scale(${scale})`, filter: `${goldText.filter} blur(${blur}px)`, opacity: interpolate(p, [0, 0.3], [0, 1], clamp) }}>{children}</div>
      <div style={{ ...goldText, position: 'absolute', inset: 0, opacity: echo, transform: `scale(${echoScale})`, filter: 'blur(2px)' }}>{children}</div>
    </div>
  );
};

/** Soft rise-and-fade narrative line. */
export const Line: React.FC<{ at?: number; out?: number; children: React.ReactNode; size?: number; style?: React.CSSProperties; italic?: boolean }> = ({ at = 0, out, children, size = 64, style, italic = true }) => {
  const frame = useCurrentFrame();
  const inP = interpolate(frame, [at, at + 18], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const outP = out === undefined ? 1 : interpolate(frame, [out, out + 10], [1, 0], clamp);
  return (
    <div
      style={{
        fontFamily: SERIF,
        fontStyle: italic ? 'italic' : 'normal',
        fontSize: size,
        color: CREAM,
        textShadow: '0 4px 24px #000c, 0 2px 2px #000a',
        opacity: inP * outP,
        transform: `translateY(${(1 - inP) * 30}px)`,
        filter: `blur(${(1 - inP) * 8}px)`,
        letterSpacing: '0.01em',
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** Small caps eyebrow in gold. */
export const Eyebrow: React.FC<{ at?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ at = 0, children, style }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [at, at + 20], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 30, color: GOLD, letterSpacing: `${0.2 + (1 - p) * 0.4}em`, opacity: p, textShadow: '0 2px 14px #000', ...style }}>
      {children}
    </div>
  );
};

/** Full-bleed still with a slow push (or punch) and optional focus point. */
export const KenBurns: React.FC<{ src: string; from?: number; to?: number; x?: [number, number]; y?: [number, number]; dur: number; style?: React.CSSProperties; ease?: boolean }> = ({ src, from = 1.1, to = 1.25, x = [50, 50], y = [50, 50], dur, style, ease = false }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [0, dur], [0, 1], { ...clamp, easing: ease ? Easing.out(Easing.exp) : Easing.linear });
  const s = from + (to - from) * t;
  const ox = x[0] + (x[1] - x[0]) * t;
  const oy = y[0] + (y[1] - y[0]) * t;
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Img src={staticFile(src)} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${s})`, transformOrigin: `${ox}% ${oy}%`, ...style }} />
    </AbsoluteFill>
  );
};

/** Camera shake on every hit, decaying fast. */
export function useShake() {
  const frame = useCurrentFrame();
  let x = 0, y = 0, r = 0, zoom = 0;
  for (const h of HITS) {
    const d = frame - h.t * FPS;
    if (d < 0 || d > 16) continue;
    const a = h.power * Math.exp(-d / 3.2);
    x += (random(`x${h.t}${frame}`) - 0.5) * 34 * a;
    y += (random(`y${h.t}${frame}`) - 0.5) * 26 * a;
    r += (random(`r${h.t}${frame}`) - 0.5) * 0.9 * a;
    zoom += 0.05 * a;
  }
  return `translate(${x}px, ${y}px) rotate(${r}deg) scale(${1 + zoom})`;
}

export const Flashes: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <>
      {HITS.filter((h) => h.flash).map((h) => {
        const d = frame - h.t * FPS;
        if (d < 0 || d > 12) return null;
        const o = Math.exp(-d / 2.4) * Math.min(1, h.power);
        return <AbsoluteFill key={h.t} style={{ background: h.flash, opacity: o * 0.85, mixBlendMode: h.flash === '#c4281d' ? 'screen' : 'normal' }} />;
      })}
    </>
  );
};

/** Film grain, vignette and a warm grade over everything. */
export const Finish: React.FC = () => {
  const frame = useCurrentFrame();
  const seed = Math.floor(frame / 2) % 12;
  return (
    <>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 75% 70% at 50% 50%, transparent 55%, #000000d0 100%)', pointerEvents: 'none' }} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, #ffb35a10, transparent 40%, #0a3a3a22)', mixBlendMode: 'overlay' }} />
      <AbsoluteFill style={{ opacity: 0.11, mixBlendMode: 'overlay' }}>
        <svg width="1920" height="1080">
          <filter id={`g${seed}`}>
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={seed} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter={`url(#g${seed})`} />
        </svg>
      </AbsoluteFill>
    </>
  );
};

/** Drifting golden embers. */
export const Embers: React.FC<{ count?: number; opacity?: number }> = ({ count = 60, opacity = 1 }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity, pointerEvents: 'none' }}>
      {Array.from({ length: count }, (_, i) => {
        const speed = 0.6 + random(`s${i}`) * 2.2;
        const x0 = random(`x${i}`) * 1920;
        const y = 1120 - ((random(`y${i}`) * 1200 + frame * speed * 2.2) % 1240);
        const x = x0 + Math.sin(frame / (20 + random(`w${i}`) * 30) + i) * 30;
        const size = 2 + random(`z${i}`) * 5;
        const tw = 0.5 + 0.5 * Math.sin(frame / 6 + i * 3);
        return (
          <div key={i} style={{ position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: '50%', background: '#ffd98a', boxShadow: `0 0 ${size * 3}px #ffb347`, opacity: 0.35 + 0.65 * tw }} />
        );
      })}
    </AbsoluteFill>
  );
};

/** Fade a scene in from / out to black at its edges. */
export const Edges: React.FC<{ dur: number; inF?: number; outF?: number; children: React.ReactNode }> = ({ dur, inF = 0, outF = 0, children }) => {
  const frame = useCurrentFrame();
  const a = inF ? interpolate(frame, [0, inF], [0, 1], clamp) : 1;
  const b = outF ? interpolate(frame, [dur - outF, dur], [1, 0], clamp) : 1;
  return <AbsoluteFill style={{ opacity: a * b }}>{children}</AbsoluteFill>;
};
