// Copies the SecretEmpires ABI from the Hardhat build into the frontend.
// Run `npm run compile` in ../secret-empires first.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../../secret-empires/artifacts/contracts/SecretEmpires.sol/SecretEmpires.json', import.meta.url));
const out = fileURLToPath(new URL('../src/chain/abi.generated.json', import.meta.url));
const { abi } = JSON.parse(readFileSync(src, 'utf8'));
writeFileSync(out, JSON.stringify(abi, null, 2) + '\n');
console.log(`Wrote ${abi.length} ABI entries to src/chain/abi.generated.json`);
