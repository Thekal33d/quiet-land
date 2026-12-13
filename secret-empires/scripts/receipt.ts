// Seat 0 decrypts its own private receipt on Sepolia (user decryption through Zama's relayer).
import { deployments, ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
async function main() {
  await fhevm.initializeCLIApi();
  const [me] = await ethers.getSigners();
  const address = (await deployments.get("SecretEmpires")).address;
  const c = await ethers.getContractAt("SecretEmpires", address, me);
  const id = BigInt(process.env.GAME ?? 1);
  const h = await c.getSeatHandles(id, 0);
  const t0 = Date.now();
  const bal = await fhevm.userDecryptEuint(FhevmType.euint64, h.balance, address, me);
  const deeds = await fhevm.userDecryptEuint(FhevmType.euint16, h.deeds, address, me);
  const rent = await fhevm.userDecryptEuint(FhevmType.euint64, h.lastRent, address, me);
  const income = await fhevm.userDecryptEuint(FhevmType.euint64, h.lastIncome, address, me);
  const ok = await fhevm.userDecryptEbool(h.lastBuyOk, address, me);
  console.log(`seat 0: balance ${bal}, deeds 0b${deeds.toString(2)}, lastRent ${rent}, lastIncome ${income}, lastBuyOk ${ok} (${Date.now() - t0} ms for 5 decrypts)`);
  // A bot seat's balance is readable by nobody, the operator included.
  const b = await c.getSeatHandles(id, 1);
  try {
    await fhevm.userDecryptEuint(FhevmType.euint64, b.balance, address, me);
    console.log("UNEXPECTED: operator decrypted a bot balance");
  } catch (e) {
    console.log(`bot seat 1 balance, as operator: refused (${(e as Error).message.slice(0, 70)}...)`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
