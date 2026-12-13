import { existsSync } from 'node:fs';
import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setCrf(16);

// Remotion's bundled chrome-headless-shell hangs on this macOS; use Playwright's Chromium when present.
const playwrightChrome = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
if (existsSync(playwrightChrome)) Config.setBrowserExecutable(playwrightChrome);
