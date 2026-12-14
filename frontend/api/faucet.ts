// Vercel Function: gives a small amount of Sepolia ETH to players who signed in with Web3Auth
// (MetaMask Embedded Wallets), so a new player can play without finding a faucet.
//
// POST /api/faucet  { idToken }  →  { status: 'sent' | 'funded', hash?, amount }
//
// The Web3Auth identity token is checked against Web3Auth's public keys, its issuer, and this project's
// client ID (the audience), so only someone who really signed in to this game can claim, and only for the wallet
// the token names. A wallet is topped up only while its balance is below LOW, so a claim can't be repeated to
// pile up ETH. Environment: FAUCET_PRIVATE_KEY (a separate wallet, not the bot operator's), WEB3AUTH_CLIENT_ID,
// optional SEPOLIA_RPC_URL, FAUCET_AMOUNT_ETH.

import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { computeAddress, formatEther, JsonRpcProvider, parseEther, Wallet } from 'ethers';

const RPC = process.env.SEPOLIA_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com';
const AMOUNT = parseEther(process.env.FAUCET_AMOUNT_ETH ?? '0.003');
/** Only wallets holding less than this get topped up. */
const LOW = parseEther('0.001');

// Social logins and external wallets are signed by different Web3Auth issuers
// (https://api-auth.web3auth.io and https://authjs.web3auth.io, keys at <issuer>/jwks). Other Web3Auth hosts
// (for example on devnet, or the older openlogin.com) are accepted the same way, but only over https on those domains.
const TRUSTED = /^https:\/\/([a-z0-9-]+\.)*(web3auth\.io|openlogin\.com)$/;
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
// The SDK's own identity token (getAuthTokenInfo) names its issuer as the bare "web3auth.io". Its signing key is
// published by Web3Auth's citadel service (seen for sapphire_devnet); the auth servers' sets are checked as well.
// A key is looked up in each set, in turn, by the token's key id.
const BARE: Record<string, string[]> = {
  'web3auth.io': [
    'https://api.web3auth.io/citadel-service/.well-known/jwks.json',
    'https://api-auth.web3auth.io/jwks',
    'https://api-develop-auth.web3auth.io/jwks',
  ],
};
function remote(url: string) {
  if (!keySets.has(url)) keySets.set(url, createRemoteJWKSet(new URL(url)));
  return keySets.get(url)!;
}
function keysFor(iss: string): JWTVerifyGetKey | undefined {
  const urls = BARE[iss] ?? (TRUSTED.test(iss) ? [iss + '/jwks'] : []);
  if (!urls.length) return undefined;
  return async (header, token) => {
    let last: unknown;
    for (const url of urls) {
      try {
        return await remote(url)(header, token);
      } catch (err) {
        last = err;
        if ((err as { code?: string }).code !== 'ERR_JWKS_NO_MATCHING_KEY') throw err;
      }
    }
    throw new Error(`no Web3Auth key matches the token (kid ${String(header.kid).slice(0, 60)}, alg ${header.alg})`, { cause: last });
  };
}

interface TokenWallet {
  type?: string;
  public_key?: string;
  address?: string;
  curve?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function verify(idToken: string, clientId: string): Promise<JWTPayload> {
  const [, payload] = idToken.split('.');
  let iss = '';
  try {
    iss = String(JSON.parse(Buffer.from(payload ?? '', 'base64url').toString()).iss ?? '');
  } catch {
    throw new Error('The sign-in token is not a JWT');
  }
  const keys = keysFor(iss.replace(/\/$/, ''));
  if (!keys) throw new Error('Unknown token issuer "' + iss.slice(0, 80) + '"');
  const options = { algorithms: ['ES256'], issuer: iss, audience: clientId };
  try {
    return (await jwtVerify(idToken, keys, options)).payload;
  } catch (err) {
    // A token without a key id matches every key in the set: jose then lets us try each one in turn.
    if ((err as { code?: string }).code !== 'ERR_JWKS_MULTIPLE_MATCHING_KEYS') throw err;
    for await (const key of err as unknown as AsyncIterable<CryptoKey>) {
      try {
        return (await jwtVerify(idToken, key, options)).payload;
      } catch (e) {
        if ((e as { code?: string }).code !== 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED') throw e;
      }
    }
    throw new Error('signature verification failed');
  }
}

/** The wallet address the token vouches for: the app key's address for social logins, or the external wallet's. */
function addressOf(claims: JWTPayload): string {
  const wallets = (claims.wallets ?? []) as TokenWallet[];
  const app = wallets.find((w) => w.type === 'web3auth_app_key' && w.public_key && (w.curve ?? 'secp256k1') === 'secp256k1');
  if (app?.public_key) {
    let hex = app.public_key.replace(/^0x/, '');
    if (hex.length === 128) hex = '04' + hex; // uncompressed x‖y without its 04 prefix
    return computeAddress('0x' + hex);
  }
  const ext = wallets.find((w) => w.type === 'ethereum' && w.address);
  if (ext?.address) return ext.address;
  throw new Error('The token names no Ethereum wallet');
}

/** GET /api/faucet: the faucet's own address and balance (both public on-chain), to check it is funded. */
export async function GET(): Promise<Response> {
  const key = process.env.FAUCET_PRIVATE_KEY;
  if (!key) return json({ configured: false });
  const provider = new JsonRpcProvider(RPC, 11155111, { staticNetwork: true });
  const address = new Wallet(key.startsWith('0x') ? key : '0x' + key).address;
  return json({
    configured: Boolean(process.env.WEB3AUTH_CLIENT_ID),
    address,
    balance: formatEther(await provider.getBalance(address)),
    amount: formatEther(AMOUNT),
  });
}

export async function POST(request: Request): Promise<Response> {
  const key = process.env.FAUCET_PRIVATE_KEY;
  const clientId = process.env.WEB3AUTH_CLIENT_ID;
  if (!key || !clientId) return json({ error: 'The faucet is not configured.' }, 503);

  let idToken: string;
  let expected: string | undefined;
  try {
    ({ idToken, address: expected } = (await request.json()) as { idToken: string; address?: string });
    if (typeof idToken !== 'string' || idToken.length > 8192) throw new Error();
  } catch {
    return json({ error: 'Send { idToken }.' }, 400);
  }

  let to: string;
  try {
    to = addressOf(await verify(idToken, clientId));
  } catch (err) {
    console.error('faucet: token rejected:', (err as Error).message);
    return json({ error: 'Sign-in could not be verified: ' + (err as Error).message }, 401);
  }
  if (expected && expected.toLowerCase() !== to.toLowerCase()) {
    console.error('faucet: address mismatch', expected, to);
    return json({ error: `Your sign-in names wallet ${to}, not the connected ${expected}.` }, 409);
  }

  const provider = new JsonRpcProvider(RPC, 11155111, { staticNetwork: true });
  const balance = await provider.getBalance(to);
  if (balance >= LOW) return json({ status: 'funded', address: to, balance: formatEther(balance) });

  const faucet = new Wallet(key.startsWith('0x') ? key : '0x' + key, provider);
  const block = await provider.getBlock('latest');
  const tip = 10_000_000n; // 0.01 gwei, as in the game client
  const base = block?.baseFeePerGas ?? 1_000_000_000n;
  try {
    const tx = await faucet.sendTransaction({ to, value: AMOUNT, maxPriorityFeePerGas: tip, maxFeePerGas: base * 2n + tip });
    return json({ status: 'sent', address: to, hash: tx.hash, amount: formatEther(AMOUNT) });
  } catch (err) {
    console.error('faucet: send failed:', (err as Error).message);
    const low = (await provider.getBalance(faucet.address)) < AMOUNT;
    return json({ error: low ? 'The faucet is empty. Please tell the game’s team.' : (err as Error).message }, 503);
  }
}
