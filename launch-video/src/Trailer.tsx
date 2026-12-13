import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, OffthreadVideo, random, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Audio } from '@remotion/media';
import { CREAM, DISPLAY, GOLD, loadFonts, SANS, SERIF, TEAL, WAX } from './fonts';
import { clamp, Edges, Embers, Eyebrow, Finish, Flashes, goldText, KenBurns, Line, Slam, useShake } from './fx';
import { f, FPS, SCENES } from './timeline';

loadFonts();

const len = (k: keyof typeof SCENES) => f(SCENES[k][1]) - f(SCENES[k][0]);
const Scene: React.FC<{ k: keyof typeof SCENES; children: React.ReactNode }> = ({ k, children }) => (
  <Sequence from={f(SCENES[k][0])} durationInFrames={len(k)} name={k}>
    {children}
  </Sequence>
);
const Center: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', ...style }}>{children}</AbsoluteFill>
);
const Shade: React.FC<{ o?: number; style?: React.CSSProperties }> = ({ o = 0.55, style }) => (
  <AbsoluteFill style={{ background: `radial-gradient(ellipse 70% 60% at 50% 50%, rgba(8,24,22,${o * 0.6}), rgba(6,18,17,${o}))`, ...style }} />
);

// ── 1. Cold open: a ticking clock in the dark ─────────────────────────────
const ColdOpen = () => {
  const frame = useCurrentFrame();
  const tickN = Math.floor((frame - 6) / 15);
  const hand = tickN * 30 + spring({ frame: (frame - 6) % 15, fps: FPS, config: { damping: 8, stiffness: 400 } }) * 30;
  const glow = interpolate(frame, [80, 120], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: '#030707' }}>
      <Center>
        <svg width="420" height="420" viewBox="-210 -210 420 420" style={{ position: 'absolute', opacity: interpolate(frame, [0, 30], [0, 0.55], clamp) }}>
          <circle r="200" fill="none" stroke={GOLD} strokeOpacity="0.25" strokeWidth="1.5" />
          {Array.from({ length: 12 }, (_, i) => (
            <line key={i} x1="0" y1="-188" x2="0" y2={i % 3 ? -178 : -166} stroke={GOLD} strokeWidth={i % 3 ? 2 : 4} transform={`rotate(${i * 30})`} />
          ))}
          <line x1="0" y1="20" x2="0" y2="-160" stroke={GOLD} strokeWidth="3" strokeLinecap="round" transform={`rotate(${hand})`} />
          <circle r="7" fill={GOLD} />
        </svg>
        <Eyebrow at={8} style={{ marginBottom: 26 }}>Quiet Land</Eyebrow>
        <Line at={32} size={78}>A peaceful little harbor.</Line>
      </Center>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 50%, #fff4dc, transparent 60%)', opacity: glow * 0.7, transform: `scale(${0.3 + glow * 1.4})` }} />
    </AbsoluteFill>
  );
};

// ── 2. The painted harbor ───────────────────────────────────────────────────
const Harbor = () => (
  <AbsoluteFill>
    <KenBurns src="art/harbor.webp" from={1.32} to={1.08} x={[62, 58]} y={[48, 52]} dur={len('harbor')} ease />
    <AbsoluteFill style={{ background: 'linear-gradient(0deg, #071a19ee 0%, transparent 42%)' }} />
    <AbsoluteFill style={{ justifyContent: 'flex-end', padding: '0 0 120px 140px' }}>
      <Line at={14} size={84}>Sunlight. Lemon trees.</Line>
      <Line at={42} size={84} style={{ color: GOLD }}>Neighbors who always smile.</Line>
    </AbsoluteFill>
  </AbsoluteFill>
);

// ── 3. The four rivals ─────────────────────────────────────────────────────
const RIVALS = [
  { name: 'Kemi', i: 1, color: '#b65e40' },
  { name: 'Bayo', i: 2, color: '#397b53' },
  { name: 'Zara', i: 3, color: '#8c5979' },
  { name: 'You', i: 0, color: '#326976' },
];
const Portraits = () => {
  const frame = useCurrentFrame();
  const sinister = interpolate(frame, [93, 105], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: TEAL }}>
      <KenBurns src="art/harbor.webp" from={1.2} to={1.3} dur={len('portraits')} style={{ filter: 'blur(18px) brightness(0.35)' }} />
      <Center style={{ flexDirection: 'row', gap: 70, transform: `translateY(${-50 - sinister * 40}px)` }}>
        {RIVALS.map((r, n) => {
          const at = n * 27;
          const p = spring({ frame: frame - at, fps: FPS, config: { damping: 12, stiffness: 220 } });
          const dir = n % 2 ? 1 : -1;
          return (
            <div key={r.name} style={{ opacity: frame >= at ? 1 : 0, transform: `translateY(${(1 - p) * 500 * dir}px) rotate(${(1 - p) * 14 * dir}deg)`, textAlign: 'center' }}>
              <div style={{ width: 330, height: 330, borderRadius: '50%', padding: 10, background: `conic-gradient(from 200deg, #f9e1a8, #a87a32, #f3d28c, #7c5522, #f9e1a8)`, boxShadow: `0 30px 80px #000c, 0 0 0 4px ${r.color}` }}>
                <div style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', position: 'relative' }}>
                  <Img src={staticFile('art/harbor-portraits.webp')} style={{ position: 'absolute', height: '100%', left: `${-r.i * 100}%`, imageRendering: 'auto', filter: `saturate(${1 - sinister * 0.6}) contrast(${1 + sinister * 0.25}) brightness(${1 - sinister * 0.35})` }} />
                  <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 40%, transparent 40%, ${WAX}cc)`, opacity: sinister * 0.8 }} />
                </div>
              </div>
              <div style={{ ...goldText, fontSize: 54, marginTop: 26, letterSpacing: '0.12em' }}>{r.name === 'You' ? 'YOU' : r.name.toUpperCase()}</div>
            </div>
          );
        })}
      </Center>
      <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 90 }}>
        <Line at={93} size={80}>But everyone here has a <span style={{ color: '#ff6a50' }}>secret.</span></Line>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ── 4. The sealed deed ─────────────────────────────────────────────────────
const Deed = () => {
  const frame = useCurrentFrame();
  const hit = 18; // 13.2s
  const drop = spring({ frame: frame - (hit - 8), fps: FPS, config: { damping: 9, stiffness: 300, mass: 0.6 } });
  const ring = interpolate(frame, [hit, hit + 22], [0, 1], clamp);
  const zoom = interpolate(frame, [0, len('deed')], [1.05, 1.18]);
  return (
    <AbsoluteFill style={{ background: '#3a0e0a' }}>
      <Center style={{ transform: `scale(${zoom})` }}>
        <Img src={staticFile('art/deed.webp')} style={{ width: 1100, height: 1100, objectFit: 'cover', borderRadius: 4, boxShadow: '0 40px 120px #000' }} />
      </Center>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 35%, #1a0503ee 80%)' }} />
      {frame >= hit - 8 && (
        <Center>
          <div style={{ position: 'absolute', width: 600, height: 600, borderRadius: '50%', border: `${(1 - ring) * 30}px solid #ff5a3c`, transform: `scale(${0.4 + ring * 1.8})`, opacity: 1 - ring }} />
          <Img src={staticFile('art/piece-wax.webp')} style={{ width: 300, transform: `scale(${interpolate(drop, [0, 1], [4, 1])}) rotate(${(1 - drop) * -30}deg)`, opacity: interpolate(drop, [0, 0.2], [0, 1], clamp), filter: 'drop-shadow(0 20px 30px #000c)' }} />
        </Center>
      )}
      <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 110 }}>
        <Slam at={hit + 4} size={104} from={1.6}>EVERY DEED IS SEALED</Slam>
        <Line at={hit + 30} size={50} style={{ marginTop: 22 }}>Only the owner knows what they own.</Line>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ── 5. Sixteen properties ──────────────────────────────────────────────────
const NAMES = ['Town Square', 'Bakery', 'Docks', 'Market', 'Arcade', 'Mill', 'Chapel', 'Forge', 'Tailor', 'Cinema', 'Library', 'Garage', 'Diner', 'Florist', 'Barber', 'Hotel'];
const Town = () => {
  const frame = useCurrentFrame();
  const pull = interpolate(frame, [36, 90], [0.98, 0.84], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const tilt = interpolate(frame, [0, 90], [8, -4]);
  const titleP = interpolate(frame, [40, 56], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 45%, #f6ead0, #d9c294)' }}>
      <Center style={{ transform: `scale(${pull}) perspective(1800px) rotateX(${tilt}deg)` }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 210px)', gap: '6px 18px' }}>
          {NAMES.map((n, i) => {
            const at = i * 3.75;
            const p = spring({ frame: frame - at, fps: FPS, config: { damping: 11, stiffness: 320 } });
            const col = i % 4, row = Math.floor(i / 4);
            return (
              <div key={n} style={{ textAlign: 'center', opacity: frame >= at ? 1 : 0, transform: `scale(${0.3 + p * 0.7}) translateY(${(1 - p) * 60}px)` }}>
                <div style={{ width: 210, height: 210, backgroundImage: `url(${staticFile('art/town-pieces.webp')})`, backgroundSize: '840px 840px', backgroundPosition: `${-col * 210}px ${-row * 210}px`, filter: 'drop-shadow(0 10px 10px #7a5a2a55)' }} />
                <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 22, color: '#5a3a1a', letterSpacing: '0.08em', marginTop: -10 }}>{n.toUpperCase()}</div>
              </div>
            );
          })}
        </div>
      </Center>
      <Center style={{ opacity: titleP }}>
        <div style={{ background: '#0e2826ee', padding: '26px 70px', borderRadius: 10, border: `2px solid ${GOLD}`, transform: `scale(${0.8 + titleP * 0.2})`, boxShadow: '0 30px 80px #0008' }}>
          <div style={{ ...goldText, fontSize: 88, letterSpacing: '0.06em' }}>16 PROPERTIES</div>
          <div style={{ fontFamily: SERIF, fontStyle: 'italic', color: CREAM, fontSize: 40, textAlign: 'center', marginTop: 6 }}>Bakery to Hotel. Each one earns rent.</div>
        </div>
      </Center>
    </AbsoluteFill>
  );
};

// ── Title cards that slam ─────────────────────────────────────────────────
const SlamCard: React.FC<{ words: string[]; sub?: string; bg?: string; red?: boolean }> = ({ words, sub, bg = 'harbor.webp', red }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: '#040b0b' }}>
      <KenBurns src={`art/${bg}`} from={1.4} to={1.55} dur={75} style={{ filter: `blur(10px) brightness(0.28) ${red ? 'sepia(1) hue-rotate(-30deg) saturate(3)' : ''}` }} />
      <Center>
        {words.map((w, i) => (
          <Slam key={w} at={i * 5} size={190} style={{ marginTop: i ? -10 : 0 }}>{w}</Slam>
        ))}
        {sub && <Line at={18} size={46} style={{ marginTop: 30 }}>{sub}</Line>}
      </Center>
      <AbsoluteFill style={{ background: `linear-gradient(90deg, transparent ${interpolate(frame, [0, 40], [-30, 130])}%, #fff4dc33 ${interpolate(frame, [0, 40], [-20, 140])}%, transparent ${interpolate(frame, [0, 40], [-10, 150])}%)`, mixBlendMode: 'overlay' }} />
    </AbsoluteFill>
  );
};

// ── Gameplay pieces ──────────────────────────────────────────────────────
const Callout: React.FC<{ step: string; title: string; text: string; at?: number }> = ({ step, title, text, at = 4 }) => {
  const frame = useCurrentFrame();
  const p = spring({ frame: frame - at, fps: FPS, config: { damping: 15, stiffness: 200 } });
  return (
    <div style={{ position: 'absolute', left: 110, top: 120, transform: `translateX(${(1 - p) * -700}px)`, opacity: p }}>
      <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 24, letterSpacing: '0.3em', color: GOLD, marginBottom: 6 }}>{step}</div>
      <div style={{ ...goldText, fontSize: 112, lineHeight: 1 }}>{title}</div>
      <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 44, color: CREAM, textShadow: '0 3px 16px #000', marginTop: 10 }}>{text}</div>
    </div>
  );
};
const Route = () => (
  <AbsoluteFill>
    <KenBurns src="shots/04-route.jpg" from={1.15} to={1.55} x={[52, 50]} y={[58, 55]} dur={len('route')} ease />
    <AbsoluteFill style={{ background: 'linear-gradient(90deg, #061615ee, #06161588 40%, transparent 65%)' }} />
    <Callout step="01 · WALK" title="CHOOSE A ROUTE" text="One, two or three stops around the harbor." />
  </AbsoluteFill>
);
const SealPanel = () => (
  <AbsoluteFill>
    <KenBurns src="shots/05-buy.jpg" from={1.6} to={2.0} x={[66, 74]} y={[86, 88]} dur={len('sealPanel')} ease />
    <AbsoluteFill style={{ background: 'linear-gradient(90deg, #061615f2, #06161599 45%, transparent 70%)' }} />
    <Callout step="02 · BUY" title="BUY IN THE DARK" text="Your purchase is encrypted. Nobody sees it." />
  </AbsoluteFill>
);
const Sealed = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(frame, [0, 60], [1.55, 1.4])})`, transformOrigin: '46% 46%' }}>
        <OffthreadVideo src={staticFile('shots/gameplay.mp4')} trimBefore={Math.round(42.2 * FPS)} muted />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'linear-gradient(0deg, #061615ee, transparent 45%)' }} />
      <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 80 }}>
        <Eyebrow at={2}>03 · SEAL</Eyebrow>
        <Line at={6} size={62} style={{ marginTop: 10 }}>Your rivals only see where you walked.</Line>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ── The raid ────────────────────────────────────────────────────────────
const Raid = () => {
  const frame = useCurrentFrame();
  const reveal = f(2.2);
  const red = interpolate(frame, [reveal, reveal + 6, reveal + 40], [0, 1, 0.35], clamp);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(frame, [0, reveal, reveal + 4, 120], [1.3, 1.62, 1.75, 1.8], { ...clamp, easing: Easing.inOut(Easing.quad) })})`, transformOrigin: '50% 46%' }}>
        <OffthreadVideo src={staticFile('shots/gameplay.mp4')} trimBefore={Math.round(52.55 * FPS)} muted />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 50%, transparent 30%, ${WAX})`, opacity: red * 0.8, mixBlendMode: 'multiply' }} />
      <AbsoluteFill style={{ padding: '90px 110px' }}>
        <Line at={2} out={reveal - 4} size={74} italic={false} style={{ fontFamily: DISPLAY, color: CREAM }}>Suspect a rival?</Line>
        <Line at={20} out={reveal - 4} size={52}>Raid the plot you think they secretly own.</Line>
      </AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 90 }}>
        <Slam at={reveal + 6} size={104} from={1.8}>GUESS WRONG? PAY UP.</Slam>
        <Line at={reveal + 26} size={52} style={{ marginTop: 16, color: '#ffb3a0' }}>Guess right, and their vault is yours.</Line>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ── Montage: accelerating cuts ───────────────────────────────────────────
type Shot = { src: string; video?: number; word: string; x?: number; y?: number };
const SHOTS: Shot[] = [
  { src: 'shots/09-rotated.jpg', word: 'BLUFF.' },
  { src: 'art/island.webp', word: 'SCHEME.' },
  { src: 'shots/gameplay.mp4', video: 66.5, word: 'BUY.' },
  { src: 'art/rent.webp', word: 'COLLECT RENT.' },
  { src: 'shots/10-zoom.jpg', word: 'RAID.' },
  { src: 'art/walk.webp', word: 'OUTWALK.' },
  { src: 'shots/gameplay.mp4', video: 69.5, word: 'BETRAY.' },
  { src: 'art/piece-purse.webp', word: 'HOARD.' },
  { src: 'shots/08-round1.jpg', word: 'DECEIVE.' },
  { src: 'art/piece-trophy.webp', word: 'WIN.' },
];
const Montage = () => {
  const frame = useCurrentFrame();
  const cuts = [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150];
  const idx = Math.max(0, cuts.findIndex((c, i) => frame >= c && frame < cuts[i + 1]));
  const shot = SHOTS[idx];
  const local = frame - cuts[idx];
  const punch = interpolate(local, [0, 15], [1.35, 1.15], { ...clamp, easing: Easing.out(Easing.exp) });
  const isPiece = shot.src.includes('piece-');
  return (
    <AbsoluteFill style={{ background: '#081816' }}>
      {shot.video !== undefined ? (
        <Sequence from={cuts[idx]} durationInFrames={15} key={idx}>
          <AbsoluteFill style={{ transform: `scale(${punch + 0.2})` }}>
            <OffthreadVideo src={staticFile(shot.src)} trimBefore={Math.round(shot.video * FPS)} muted />
          </AbsoluteFill>
        </Sequence>
      ) : isPiece ? (
        <Center style={{ background: 'radial-gradient(circle, #2d5a50, #081816 70%)' }}>
          <Img src={staticFile(shot.src)} style={{ width: 520, transform: `scale(${punch}) rotate(${(local - 7) * 0.8}deg)`, filter: 'drop-shadow(0 30px 40px #000)' }} />
        </Center>
      ) : (
        <AbsoluteFill style={{ transform: `scale(${punch}) rotate(${(random(`r${idx}`) - 0.5) * 3}deg)` }}>
          <Img src={staticFile(shot.src)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse, transparent 30%, #000b)' }} />
      <Center>
        <div style={{ ...goldText, fontSize: 210, letterSpacing: '0.05em', transform: `scale(${interpolate(local, [0, 5], [1.5, 1], clamp)})`, opacity: interpolate(local, [0, 2], [0, 1], clamp) }}>{shot.word}</div>
      </Center>
    </AbsoluteFill>
  );
};

// ── FHE: encrypted on-chain ───────────────────────────────────────────────
const HEX = '0123456789abcdef';
const Fhe = () => {
  const frame = useCurrentFrame();
  const cols = 48;
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 50%, #0f2e2a, #020707 75%)' }}>
      <AbsoluteFill style={{ opacity: 0.32, fontFamily: 'Menlo, monospace', fontSize: 22, color: GOLD, overflow: 'hidden' }}>
        {Array.from({ length: cols }, (_, c) => {
          const speed = 2 + random(`sp${c}`) * 6;
          const off = (frame * speed + random(`o${c}`) * 1000) % 1200;
          return (
            <div key={c} style={{ position: 'absolute', left: c * 40 + 8, top: off - 1200, lineHeight: '26px', whiteSpace: 'pre', opacity: 0.3 + random(`a${c}`) * 0.7 }}>
              {Array.from({ length: 92 }, (_, r) => HEX[Math.floor(random(`${c}-${r}-${Math.floor(frame / 4)}`) * 16)]).join('\n')}
            </div>
          );
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 45% 50% at 50% 50%, #020707f5 40%, transparent)' }} />
      <Center>
        <Img src={staticFile('art/piece-wax.webp')} style={{ width: 150, marginBottom: 26, transform: `rotate(${frame * 0.4}deg) scale(${1 + 0.04 * Math.sin(frame / 5)})`, filter: 'drop-shadow(0 0 40px #ff5a3c88)' }} />
        <Line at={4} size={60} italic={false} style={{ fontFamily: DISPLAY, letterSpacing: '0.06em' }}>EVERY DEED. EVERY COIN.</Line>
        <Slam at={38} size={112} from={1.5} style={{ marginTop: 14 }}>ENCRYPTED ON-CHAIN</Slam>
        <Line at={70} size={52} style={{ marginTop: 18 }}>Not even the blockchain knows what you own.</Line>
        <Line at={108} size={30} italic={false} style={{ fontFamily: SANS, fontWeight: 700, letterSpacing: '0.3em', color: GOLD, marginTop: 34 }}>POWERED BY ZAMA FHE</Line>
      </Center>
    </AbsoluteFill>
  );
};

// ── 4 · 6 · 1 ─────────────────────────────────────────────────────────────
const Numbers = () => {
  const frame = useCurrentFrame();
  const rows = [
    { n: '4', w: 'PLAYERS', at: 0 },
    { n: '6', w: 'ROUNDS', at: 36 },
    { n: '1', w: 'EMPIRE', at: 72 },
  ];
  return (
    <AbsoluteFill style={{ background: '#020707' }}>
      <AbsoluteFill style={{ transform: `rotate(${frame * 0.15}deg) scale(1.5)` }}>
        <Img src={staticFile('art/island.webp')} style={{ width: '100%', height: '100%', objectFit: 'contain', filter: 'brightness(0.32) saturate(0.8)' }} />
      </AbsoluteFill>
      <Center style={{ gap: 6 }}>
        {rows.map((r) => {
          const active = frame >= r.at;
          const p = spring({ frame: frame - r.at, fps: FPS, config: { damping: 12, stiffness: 260 } });
          const last = r.n === '1';
          return (
            <div key={r.w} style={{ display: 'flex', alignItems: 'baseline', gap: 40, opacity: active ? 1 : 0, transform: `scale(${interpolate(p, [0, 1], [2.2, last ? 1.15 : 1])})`, filter: `blur(${(1 - p) * 14}px)` }}>
              <span style={{ ...goldText, fontSize: last ? 230 : 190 }}>{r.n}</span>
              <span style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: last ? 120 : 96, color: last ? GOLD : CREAM, letterSpacing: '0.1em', textShadow: '0 6px 30px #000' }}>{r.w}</span>
            </div>
          );
        })}
      </Center>
    </AbsoluteFill>
  );
};

// ── Trust no one ──────────────────────────────────────────────────────────
const Trust = () => (
  <AbsoluteFill style={{ background: '#000' }}>
    <Center>
      <Line at={6} out={34} size={72}>Trust no one.</Line>
    </Center>
  </AbsoluteFill>
);

// ── Logo reveal ───────────────────────────────────────────────────────────
const Logo = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - 2, fps, config: { damping: 13, stiffness: 120, mass: 1.1 } });
  const shine = interpolate(frame, [28, 70], [-40, 140], clamp);
  const rays = interpolate(frame, [0, 40], [0, 1], clamp);
  const logoW = 1300;
  return (
    <AbsoluteFill style={{ background: '#03100f' }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(frame, [0, 225], [1.4, 1.15])}) rotate(${frame * -0.04}deg)` }}>
        <Img src={staticFile('art/island.webp')} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.42) blur(3px)' }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 60% 55% at 50% 48%, #0000 20%, #020909f0 85%)' }} />
      <AbsoluteFill
        style={{
          opacity: rays * 0.35,
          background: `repeating-conic-gradient(from ${frame * 0.3}deg at 50% 45%, #ffd98a33 0deg 4deg, transparent 4deg 16deg)`,
          maskImage: 'radial-gradient(circle at 50% 45%, #000 10%, transparent 60%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 45%, #000 10%, transparent 60%)',
        }}
      />
      <Embers count={70} opacity={interpolate(frame, [0, 30], [0, 1], clamp)} />
      <Center style={{ marginTop: -60 }}>
        <Eyebrow at={10} style={{ fontSize: 30, marginBottom: 20 }}>QUIET LAND PRESENTS</Eyebrow>
        <div style={{ position: 'relative', width: logoW, transform: `scale(${interpolate(p, [0, 1], [1.9, 1])})`, opacity: interpolate(p, [0, 0.25], [0, 1], clamp), filter: `blur(${interpolate(p, [0, 0.7], [20, 0], clamp)}px) drop-shadow(0 30px 60px #000)` }}>
          <Img src={staticFile('art/secret-empires-mark.webp')} style={{ width: '100%', display: 'block' }} />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `linear-gradient(105deg, transparent ${shine - 12}%, #fff8e0cc ${shine}%, transparent ${shine + 12}%)`,
              mixBlendMode: 'overlay',
              maskImage: `url(${staticFile('art/secret-empires-mark.webp')})`,
              WebkitMaskImage: `url(${staticFile('art/secret-empires-mark.webp')})`,
              maskSize: '100% 100%',
              WebkitMaskSize: '100% 100%',
            }}
          />
        </div>
        <Line at={60} size={60} style={{ marginTop: 26 }}>Buy deeds in secret. Unmask your rivals.</Line>
      </Center>
    </AbsoluteFill>
  );
};

// ── Call to action ────────────────────────────────────────────────────────
const Chip: React.FC<{ children: React.ReactNode; at: number }> = ({ children, at }) => {
  const frame = useCurrentFrame();
  const p = spring({ frame: frame - at, fps: FPS, config: { damping: 14, stiffness: 200 } });
  return (
    <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 28, letterSpacing: '0.12em', color: CREAM, padding: '16px 30px', border: `1.5px solid ${GOLD}88`, borderRadius: 999, background: '#0e2826cc', opacity: p, transform: `translateY(${(1 - p) * 30}px)` }}>
      {children}
    </div>
  );
};
const Cta = () => {
  const frame = useCurrentFrame();
  const pulse = 1 + 0.025 * Math.sin(frame / 6);
  return (
    <Edges dur={len('cta')} outF={30}>
      <AbsoluteFill style={{ background: TEAL }}>
        <KenBurns src="art/harbor.webp" from={1.1} to={1.2} dur={len('cta')} style={{ filter: 'brightness(0.4) blur(2px)' }} />
        <AbsoluteFill style={{ background: 'radial-gradient(ellipse 60% 60% at 50% 50%, #04121180, #020808ee)' }} />
        <Embers count={40} opacity={0.7} />
        <Center>
          <Img src={staticFile('art/secret-empires-mark.webp')} style={{ width: 640, marginBottom: 20, filter: 'drop-shadow(0 20px 40px #000)' }} />
          <div style={{ transform: `scale(${pulse})` }}>
            <Slam at={4} size={170} from={2}>PLAY NOW</Slam>
          </div>
          <Line at={18} size={50} style={{ marginTop: 8 }}>Free, right in your browser.</Line>
          <div style={{ display: 'flex', gap: 24, marginTop: 40 }}>
            <Chip at={30}>PRACTICE VS BOTS</Chip>
            <Chip at={36}>ONLINE ON SEPOLIA</Chip>
            <Chip at={42}>ENCRYPTED WITH ZAMA FHE</Chip>
          </div>
        </Center>
        <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 56 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, opacity: interpolate(frame, [50, 70], [0, 1], clamp) }}>
            <Img src={staticFile('art/quiet-land.svg')} style={{ width: 44 }} />
            <span style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 28, color: GOLD, letterSpacing: '0.2em' }}>QUIET LAND</span>
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    </Edges>
  );
};

export const Trailer: React.FC = () => {
  const shake = useShake();
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: shake }}>
        <Scene k="coldOpen"><ColdOpen /></Scene>
        <Scene k="harbor"><Harbor /></Scene>
        <Scene k="portraits"><Portraits /></Scene>
        <Scene k="deed"><Deed /></Scene>
        <Scene k="town"><Town /></Scene>
        <Scene k="buy"><SlamCard words={['BUY', 'IN SECRET']} sub="Build an empire nobody can see." /></Scene>
        <Scene k="route"><Route /></Scene>
        <Scene k="sealPanel"><SealPanel /></Scene>
        <Scene k="sealed"><Sealed /></Scene>
        <Scene k="unmask"><SlamCard words={['UNMASK', 'YOUR RIVALS']} bg="island.webp" red /></Scene>
        <Scene k="raid"><Raid /></Scene>
        <Scene k="montage"><Montage /></Scene>
        <Scene k="fhe"><Fhe /></Scene>
        <Scene k="numbers"><Numbers /></Scene>
        <Scene k="trust"><Trust /></Scene>
        <Scene k="logo"><Logo /></Scene>
        <Scene k="cta"><Cta /></Scene>
      </AbsoluteFill>
      <Flashes />
      <Finish />
      <Audio src={staticFile('audio/score.wav')} />
    </AbsoluteFill>
  );
};
