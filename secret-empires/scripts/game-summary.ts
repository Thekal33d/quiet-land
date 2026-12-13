// Prints a finished game's raids (with their public results) and the verified final scores.
import { deployments, ethers, fhevm } from "hardhat";
async function main() {
  await fhevm.initializeCLIApi();
  const c = await ethers.getContractAt("SecretEmpires", (await deployments.get("SecretEmpires")).address);
  const id = BigInt(process.env.GAME ?? (await c.gameCount()));
  const raids = await c.queryFilter(c.filters.Raid(id), -5000);
  for (const r of raids) {
    const hit = await fhevm.publicDecryptEbool(r.args.hit);
    console.log(`raid: seat ${r.args.raider} on plot ${r.args.plot}, accusing seat ${r.args.accused}: ${hit ? "HIT" : "miss"}  ${r.transactionHash}`);
  }
  const skips = await c.queryFilter(c.filters.TurnSkipped(id), -5000);
  const fin = await c.queryFilter(c.filters.Finalized(id), -5000);
  const end = await c.getEnd(id);
  console.log(`skips: ${skips.length}; finalized ${end.finalized}; winner seat ${end.winner}; scores ${end.finalScore.join(", ")}`);
  console.log(`owners: ${end.finalOwner.join(",")}`);
  if (fin[0]) console.log(`finalize tx ${fin[0].transactionHash}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
