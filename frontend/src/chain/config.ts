export const CONTRACT = (import.meta.env.VITE_CONTRACT_ADDRESS as string | undefined) ?? '';
export const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID ?? 11155111);
/** Hardhat's chain id. On it, the page uses Zama's mock FHE served by the local Hardhat node. */
export const LOCAL_CHAIN_ID = 31337;
export const RPC_URL = (import.meta.env.VITE_RPC_URL as string | undefined) ?? 'http://127.0.0.1:8545';

/** Web3Auth (MetaMask Embedded Wallets) client ID: enables "Sign in with email" for players without a wallet. */
export const WEB3AUTH_CLIENT_ID = (import.meta.env.VITE_WEB3AUTH_CLIENT_ID as string | undefined) ?? '';

export const chainReady = () => Boolean(CONTRACT && (window.ethereum || WEB3AUTH_CLIENT_ID));
/** Read-only RPC for Zama's SDK, so it can start before a wallet is connected. */
export const READ_RPC =
  (import.meta.env.VITE_READ_RPC_URL as string | undefined) ??
  (CHAIN_ID === LOCAL_CHAIN_ID ? RPC_URL : 'https://ethereum-sepolia-rpc.publicnode.com');
