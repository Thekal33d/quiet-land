import { deployments, ethers } from "hardhat";
async function main() {
  const c = await ethers.getContractAt("SecretEmpires", (await deployments.get("SecretEmpires")).address);
  const id = BigInt(process.env.GAME ?? (await c.gameCount()));
  const g = await c.getGame(id);
  console.log(`game ${id}: status ${g.status}, turn ${g.turn}, pos ${g.pos.join(",")}, isBot ${g.isBot.join(",")}, raidUsed ${g.raidUsed}`);
  console.log(`block ${await ethers.provider.getBlockNumber()}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
