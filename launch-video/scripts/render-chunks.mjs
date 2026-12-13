// Renders the trailer in short chunks, each in a fresh Remotion process with a watchdog,
// then joins them and muxes the score. Long single renders hang at random frames on this Mac.
// Run: node scripts/render-chunks.mjs   → out/quiet-land-launch.mp4
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const TOTAL = 1860, CHUNK = 150, STALL_MS = 90_000;
const dir = 'out/chunks';
mkdirSync(dir, { recursive: true });

function renderChunk(a, b, file) {
  return new Promise((resolve) => {
    const p = spawn('npx', ['remotion', 'render', 'LaunchTrailer', file, `--frames=${a}-${b}`, '--concurrency=2', '--muted', '--timeout=60000'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let last = Date.now();
    const bump = () => (last = Date.now());
    p.stdout.on('data', bump); p.stderr.on('data', bump);
    const dog = setInterval(() => { if (Date.now() - last > STALL_MS) { console.log(`  stalled, killing ${a}-${b}`); p.kill('SIGKILL'); } }, 5000);
    p.on('exit', (code) => { clearInterval(dog); resolve(code === 0 && existsSync(file)); });
  });
}

const files = [];
for (let a = 0; a < TOTAL; a += CHUNK) {
  const b = Math.min(TOTAL - 1, a + CHUNK - 1);
  const file = `${dir}/c${String(a).padStart(4, '0')}.mp4`;
  files.push(file);
  if (existsSync(file)) { console.log(`skip ${a}-${b}`); continue; }
  for (let attempt = 1; ; attempt++) {
    console.log(`render ${a}-${b} (attempt ${attempt})`);
    if (await renderChunk(a, b, file)) break;
    try { execFileSync('pkill', ['-f', 'Google Chrome for Testing']); } catch {}
    if (attempt === 4) throw new Error(`chunk ${a}-${b} failed 4 times`);
  }
}
writeFileSync(`${dir}/list.txt`, files.map((f) => `file '${f.replace(dir + '/', '')}'`).join('\n'));
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`, '-i', 'public/audio/score.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', 'out/quiet-land-launch.mp4'], { stdio: 'inherit' });
console.log('done → out/quiet-land-launch.mp4');
