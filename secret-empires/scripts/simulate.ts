import { deployments, ethers } from "hardhat";
async function main() {
  const [me] = await ethers.getSigners();
  const c = await ethers.getContractAt("SecretEmpires", (await deployments.get("SecretEmpires")).address, me);
  for (let i = 0; i < 3; i++) {
    try {
      const gas = await c.botTurn.estimateGas(1n);
      console.log(`estimate ok: ${gas}`);
    } catch (e) {
      const err = e as { data?: string; message: string };
      const parsed = err.data ? c.interface.parseError(err.data) : null;
      console.log(`estimate failed: ${parsed?.name ?? err.message.slice(0, 160)}`);
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
