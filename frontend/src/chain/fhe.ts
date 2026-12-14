// Zama relayer SDK: encrypt the secret buy, decrypt my own sealed numbers.
// Loaded lazily so practice mode never downloads the WASM.

import type { FhevmInstance } from '@zama-fhe/relayer-sdk/web';
import type { Eip1193Provider, JsonRpcSigner } from 'ethers';
import { CHAIN_ID, CONTRACT, LOCAL_CHAIN_ID, READ_RPC, RPC_URL } from './config';

let instance: Promise<FhevmInstance> | null = null;

/**
 * The SDK takes about 40 s to start on Sepolia (it downloads the network's public keys), so the page starts it
 * as soon as someone opens the online table, from a read-only RPC, before any wallet is connected.
 */
export function fhe(_provider?: Eip1193Provider): Promise<FhevmInstance> {
  instance ??= CHAIN_ID === LOCAL_CHAIN_ID ? localMock() : relayer();
  instance.catch(() => (instance = null));
  return instance;
}

/** Start the SDK in the background. Safe to call often. */
export function warmFhe() {
  if (CONTRACT) fhe().catch((err) => console.warn('FHE warm-up failed', err));
}

async function relayer() {
  const sdk = await import('@zama-fhe/relayer-sdk/web');
  await sdk.initSDK();
  return sdk.createInstance({ ...sdk.SepoliaConfig, network: READ_RPC });
}

/**
 * Local Hardhat node (`npx hardhat node` in ../secret-empires): the FHEVM plugin answers the relayer's
 * RPC methods itself, so Zama's mock instance stands in for the relayer. Dev builds only.
 */
async function localMock(): Promise<FhevmInstance> {
  const [{ MockFhevmInstance }, { JsonRpcProvider, Contract }, sdk] = await Promise.all([
    import('@fhevm/mock-utils'),
    import('ethers'),
    import('@zama-fhe/relayer-sdk/web'),
  ]);
  // The mock still makes its decryption keypairs with the SDK's KMS WASM.
  await sdk.initSDK();
  const rpc = new JsonRpcProvider(RPC_URL);
  const meta = (await rpc.send('fhevm_relayer_metadata', [])) as {
    chainId: number;
    gatewayChainId: number;
    ACLAddress: `0x${string}`;
    KMSVerifierAddress: `0x${string}`;
    InputVerifierAddress: `0x${string}`;
  };
  // The decryption and input-verification EIP-712 domains live on the gateway side; both verifiers report them (EIP-5267).
  const domainAbi = ['function eip712Domain() view returns (bytes1,string,string,uint256,address,bytes32,uint256[])'];
  const [kmsDomain, inputDomain] = await Promise.all([
    new Contract(meta.KMSVerifierAddress, domainAbi, rpc).eip712Domain(),
    new Contract(meta.InputVerifierAddress, domainAbi, rpc).eip712Domain(),
  ]);
  const mock = await MockFhevmInstance.create(
    rpc,
    rpc,
    {
      aclContractAddress: meta.ACLAddress,
      kmsContractAddress: meta.KMSVerifierAddress,
      inputVerifierContractAddress: meta.InputVerifierAddress,
      verifyingContractAddressDecryption: kmsDomain[4],
      verifyingContractAddressInputVerification: inputDomain[4],
      chainId: Number(meta.chainId),
      gatewayChainId: Number(meta.gatewayChainId),
    },
    { inputVerifierProperties: {}, kmsVerifierProperties: {} },
  );
  return mock as unknown as FhevmInstance;
}

/** One move's encrypted buy choices: offset (0 = no buy, 1..6 = plots ahead) → its handle, plus the shared proof. */
export interface SealedOffsets {
  handles: Map<number, Uint8Array>;
  proof: Uint8Array;
}

/**
 * Encrypting an input takes about 10 s on Sepolia (the zero-knowledge proof), so the page encrypts every possible
 * choice ahead of time, while the other seats play, and the move is ready the moment the player confirms it.
 * All 7 values share one proof. A handle records its position in the input, so the values go in a fresh random
 * order: the position of the handle sent with `takeTurn` says nothing about the choice. Use a batch for one move
 * only, then discard it.
 */
export async function sealOffsets(contract: string, user: string): Promise<SealedOffsets> {
  const inst = await fhe();
  const order = [0, 1, 2, 3, 4, 5, 6];
  const rand = new Uint32Array(order.length);
  crypto.getRandomValues(rand);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rand[i] % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const input = inst.createEncryptedInput(contract, user);
  for (const v of order) input.add8(v);
  const { handles, inputProof } = await input.encrypt();
  return { handles: new Map(order.map((v, i) => [v, handles[i]])), proof: inputProof };
}

const ZERO = '0x' + '0'.repeat(64);
const DAYS = 1;

interface Session {
  publicKey: string;
  privateKey: string;
  signature: string;
  start: number;
}

/** One wallet signature per day lets the page decrypt this player's handles without asking again. */
async function session(provider: Eip1193Provider, signer: JsonRpcSigner, contract: string): Promise<Session> {
  const user = await signer.getAddress();
  const key = `se.decrypt.${contract}.${user}`.toLowerCase();
  const cached = sessionStorage.getItem(key);
  if (cached) {
    const s = JSON.parse(cached) as Session;
    if (s.start + DAYS * 86400 - 600 > Date.now() / 1000) return s;
  }
  const inst = await fhe(provider);
  const { publicKey, privateKey } = inst.generateKeypair();
  const start = Math.floor(Date.now() / 1000);
  const eip = inst.createEIP712(publicKey, [contract], start, DAYS);
  const types = { UserDecryptRequestVerification: [...eip.types.UserDecryptRequestVerification] };
  const signature = await signer.signTypedData(eip.domain as Record<string, unknown>, types, eip.message);
  const s = { publicKey, privateKey, signature, start };
  sessionStorage.setItem(key, JSON.stringify(s));
  return s;
}

/** Decrypt handles this wallet is allowed to read. Returns handle → clear value. */
export async function userDecrypt(
  provider: Eip1193Provider,
  signer: JsonRpcSigner,
  contract: string,
  handles: string[],
): Promise<Record<string, bigint | boolean>> {
  const live = [...new Set(handles.filter((h) => h && h !== ZERO))];
  if (!live.length) return {};
  const inst = await fhe(provider);
  const s = await session(provider, signer, contract);
  const user = await signer.getAddress();
  const res = await inst.userDecrypt(
    live.map((handle) => ({ handle, contractAddress: contract })),
    s.privateKey,
    s.publicKey,
    s.signature.replace(/^0x/, ''),
    [contract],
    user,
    s.start,
    DAYS,
  );
  const out: Record<string, bigint | boolean> = {};
  for (const [h, v] of Object.entries(res)) if (typeof v !== 'string') out[h.toLowerCase()] = v;
  return out;
}

/**
 * Decrypt handles the contract has made public (raid verdicts, the end-of-game reveal).
 * `abi` and `proof` are what `finalize` checks on chain.
 */
export async function publicDecrypt(provider: Eip1193Provider, handles: string[]) {
  const inst = await fhe(provider);
  const res = await inst.publicDecrypt(handles);
  const values: Record<string, bigint | boolean> = {};
  for (const [h, v] of Object.entries(res.clearValues)) if (typeof v !== 'string') values[h.toLowerCase()] = v;
  return { values, abi: res.abiEncodedClearValues, proof: res.decryptionProof };
}
