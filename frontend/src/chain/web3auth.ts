// Sign in with email or a social account through Web3Auth (MetaMask Embedded Wallets), for players without a
// browser wallet. Web3Auth gives them an EIP-1193 provider that the rest of the client uses like MetaMask's.
// Loaded only when someone picks this option, so practice mode never downloads it.
//
// Dashboard (developer.metamask.io): enable Ethereum Sepolia under Chains & Networks, and allowlist this site.

import type { Eip1193Provider } from 'ethers';
import type { Web3Auth } from '@web3auth/modal';
import { WEB3AUTH_CLIENT_ID } from './config';

/** Must match the network the client ID was created on: changing it changes every player's wallet address. */
const NETWORK = (import.meta.env.VITE_WEB3AUTH_NETWORK as string | undefined) ?? 'sapphire_devnet';

let sdk: Promise<Web3Auth> | null = null;

function load(): Promise<Web3Auth> {
  sdk ??= (async () => {
    const { Web3Auth, WEB3AUTH_NETWORK } = await import('@web3auth/modal');
    const network = NETWORK === 'sapphire_mainnet' ? WEB3AUTH_NETWORK.SAPPHIRE_MAINNET : WEB3AUTH_NETWORK.SAPPHIRE_DEVNET;
    const w3a = new Web3Auth({ clientId: WEB3AUTH_CLIENT_ID, web3AuthNetwork: network });
    await w3a.init();
    return w3a;
  })();
  sdk.catch(() => (sdk = null));
  return sdk;
}

/** Open Web3Auth's sign-in window (or reuse the session) and return the player's wallet provider. */
export async function signIn(): Promise<Eip1193Provider> {
  const w3a = await load();
  if (!w3a.connection?.ethereumProvider) await w3a.connect();
  const provider = w3a.connection?.ethereumProvider;
  if (!provider) throw new Error('Sign-in was cancelled.');
  return provider as unknown as Eip1193Provider;
}

/** The signed identity token the faucet checks before sending test ETH. */
export async function identityToken(): Promise<string> {
  const { idToken } = await (await load()).getAuthTokenInfo();
  if (!idToken) throw new Error('No identity token from Web3Auth.');
  return idToken;
}

/**
 * Ask the game's faucet for a little Sepolia ETH if this wallet is nearly empty, and wait until it arrives.
 * Returns the amount sent, or null when the wallet already had enough.
 */
export async function claimTestEth(waitFor: (hash: string) => Promise<unknown>): Promise<string | null> {
  const res = await fetch('/api/faucet', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken: await identityToken() }),
  });
  const body = (await res.json().catch(() => ({}))) as { status?: string; hash?: string; amount?: string; error?: string };
  if (!res.ok) throw new Error(body.error ?? `Faucet error ${res.status}`);
  if (body.status !== 'sent' || !body.hash) return null;
  await waitFor(body.hash);
  return body.amount ?? null;
}
