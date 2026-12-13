import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    // Zama's mock FHE (local Hardhat play) imports the Node build of the relayer SDK; the browser build
    // exports the same classes. One shared copy also means one initSDK() covers both.
    alias: [{ find: /^@zama-fhe\/relayer-sdk\/node$/, replacement: '@zama-fhe/relayer-sdk/web' }],
  },
  // The relayer SDK ships WASM and workers; let Vite serve it, and the mock that imports it, as-is.
  optimizeDeps: { exclude: ['@zama-fhe/relayer-sdk', '@fhevm/mock-utils'] },
  build: { target: 'es2022' },
  worker: { format: 'es' },
});
