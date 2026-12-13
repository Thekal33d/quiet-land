// Opens a game where the deployer takes seat 0 and fills the other seats with bots.
import { deployments, ethers } from "hardhat";
async function main() {
  const [me] = await ethers.getSigners();
  const c = await ethers.getContractAt("SecretEmpires", (await deployments.get("SecretEmpires")).address, me);
  await (await c.createGame()).wait();
  // The id is the latest gameCount; read it from the GameCreated event to avoid a lagging node.
  const id = (await c.queryFilter(c.filters.GameCreated(), -5)).map((e) => e.args.gameId).pop()!;
  const r = await (await c.fillWithBots(id)).wait();
  console.log(`game ${id} started vs 3 bots (tx ${r!.hash})`);
}
main().catch((e) => { console.error(e); process.exit(1); });
