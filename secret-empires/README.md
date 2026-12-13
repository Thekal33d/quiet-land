# Secret Empires · contract and bot runner

The Hardhat project for Quiet Land: Secret Empires, built from Zama's `fhevm-hardhat-template`. The game, its
rules, what is encrypted, what leaks and the HCU table are in the [main README](../README.md).

Deployed on Sepolia at [`0x1eddDf3Ca46b7BeD10aDE9a2ae314157b6f59Fe4`](https://sepolia.etherscan.io/address/0x1eddDf3Ca46b7BeD10aDE9a2ae314157b6f59Fe4).

## Commands

```bash
npm install
npx hardhat test                          # 29 tests in the mock FHEVM
npx hardhat vars set PRIVATE_KEY          # deployer and bot operator
npx hardhat deploy --network sepolia
npx hardhat bots --network sepolia        # play every bot seat until stopped
```

Bot runner options: `--game <id>`, `--raid <0..1>` (default 0.2, from round 2), `--skip <seconds>` after a
person's deadline (default 15, `-1` = never), `--noFinish`, `--once`. On a local node, run `npx hardhat node`
and then `npx hardhat bots --network localhost`.

## Files

| Path | What it is |
|---|---|
| `contracts/SecretEmpires.sol` | The game: lobby, secret buy, rent, raids, bots, skip, score, reveal, finalize |
| `contracts/test/SecretEmpiresHarness.sol` | Test-only helper that sets a balance |
| `test/SecretEmpires.ts` | Mock-FHEVM tests, including the same-shape checks and a reference model |
| `test/BotRunner.ts` | Bot runner tests |
| `tasks/bots.ts` | The bot runner |
| `deploy/deploy.ts` | Deployment (`BOT_OPERATOR` env var, else the deployer) |
| `scripts/sepolia-game.ts` | Plays and measures a full game on Sepolia |
| `scripts/sourcify-verify.ts` | Source verification on Sourcify API v2 |
| `docs/sepolia-measurements.md` | Gas, HCU, relayer timings and every Sepolia transaction |
