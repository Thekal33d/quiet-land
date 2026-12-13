// Verifies a deployed contract on Sourcify API v2 (hardhat-verify 2.x still calls the removed v1 API).
// Usage: npx ts-node scripts/sourcify-verify.ts <address> [creationTxHash]
import fs from "fs";
import path from "path";

const CHAIN_ID = "11155111";
const CONTRACT = "contracts/SecretEmpires.sol:SecretEmpires";
const UA = "secret-empires-verify/1.0";

async function main() {
  const [address, creationTx] = process.argv.slice(2);
  // Use the exact compiler input hardhat-deploy recorded for this deployment.
  const depDir = path.join(__dirname, "..", "deployments", "sepolia");
  const dep = JSON.parse(fs.readFileSync(path.join(depDir, "SecretEmpires.json"), "utf8"));
  const input = JSON.parse(fs.readFileSync(path.join(depDir, "solcInputs", `${dep.solcInputHash}.json`), "utf8"));
  const body = {
    stdJsonInput: input,
    compilerVersion: JSON.parse(dep.metadata).compiler.version,
    contractIdentifier: CONTRACT,
    ...(creationTx ? { creationTransactionHash: creationTx } : {}),
  };
  const res = await fetch(`https://sourcify.dev/server/v2/verify/${CHAIN_ID}/${address}`, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": UA },
    body: JSON.stringify(body),
  });
  const job = await res.json();
  console.log("submitted:", res.status, JSON.stringify(job));
  if (!job.verificationId) return;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const s = await (await fetch(`https://sourcify.dev/server/v2/verify/${job.verificationId}`, { headers: { "user-agent": UA } })).json();
    if (s.isJobCompleted) {
      console.log(JSON.stringify(s.contract ?? s.error, null, 1));
      return;
    }
  }
  console.log("still pending; check https://sourcify.dev/server/v2/verify/" + job.verificationId);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
