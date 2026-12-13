import { ethers } from "hardhat";

async function main() {
  const [s] = await ethers.getSigners();
  const bal = await ethers.provider.getBalance(s.address);
  const fee = await ethers.provider.getFeeData();
  console.log(`deployer ${s.address}`);
  console.log(`balance  ${ethers.formatEther(bal)} ETH`);
  console.log(`gasPrice ${ethers.formatUnits(fee.gasPrice ?? 0n, "gwei")} gwei`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
