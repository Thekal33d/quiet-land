# Secret Empires · launch trailer

A 62-second Remotion trailer for Quiet Land: Secret Empires (1920×1080, 30 fps).

```bash
npm install
npm run studio   # preview and scrub in the browser
node scripts/render-chunks.mjs   # → out/quiet-land-launch.mp4 (chunked, with a stall watchdog)
```

## How it fits together

| Path | What it is |
| --- | --- |
| `src/timeline.ts` | Scene times and the hits that shake and flash the frame. |
| `scripts/gen-score.mjs` | Synthesizes the soundtrack (booms, braams, clock ticks, risers, bass pulse) on the same times. Run `node scripts/gen-score.mjs` after changing the timeline. |
| `src/Trailer.tsx` | The 17 scenes: cold open, harbor, rivals, sealed deed, 16 properties, gameplay, the raid, the montage, FHE, 4·6·1, logo, call to action. |
| `src/fx.tsx` | Slam text, Ken Burns, shake, flashes, embers, grain. |
| `public/art`, `public/fonts` | Copied from `frontend/public`. |
| `public/shots` | Screenshots and a recording of a practice match in the real client (Playwright, 1920×1080). |

Remotion's bundled headless Chrome hangs on this Mac, so `remotion.config.ts` uses Playwright's Chromium
(`~/Library/Caches/ms-playwright/chromium-1234`) when it is installed.
