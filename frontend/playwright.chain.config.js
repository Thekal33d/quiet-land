// Online-mode playtest against a local Hardhat node running the real SecretEmpires contract
// with Zama's mock FHE. Run: npm run playtest:chain
import { defineConfig } from '@playwright/test';

// First deployment on a fresh Hardhat node from the default mnemonic. Override if yours differs.
const contract = process.env.LOCAL_CONTRACT ?? '0x5FbDB2315678afecb367f032d93F642f64180aa3';

export default defineConfig({
  testDir: './tests',
  testMatch: 'online.spec.ts',
  timeout: 600_000,
  expect: { timeout: 30_000 },
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4178',
    viewport: { width: 1440, height: 960 },
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: ['--enable-unsafe-swiftshader'],
    },
  },
  webServer: [
    {
      command: 'npx hardhat node --port 8545',
      cwd: '../secret-empires',
      port: 8545,
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'npx vite --host 127.0.0.1 --port 4178 --strictPort --bypass-lock',
      url: 'http://127.0.0.1:4178',
      reuseExistingServer: !process.env.CI,
      env: { VITE_CONTRACT_ADDRESS: contract, VITE_CHAIN_ID: '31337', VITE_RPC_URL: 'http://127.0.0.1:8545' },
    },
  ],
});
