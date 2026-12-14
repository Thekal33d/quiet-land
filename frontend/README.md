# Secret Empires · frontend

The playable 3D client for Quiet Land: Secret Empires. Vite + TypeScript + three.js, with
ethers and the Zama relayer SDK for the on-chain game.

## Run

```bash
npm install
npm run dev
```

**Practice against bots** works straight away: the whole game runs in the browser.

**Play on Sepolia** turns on when `VITE_CONTRACT_ADDRESS` is set (copy `.env.example` to `.env`)
and a browser wallet is installed.

**Play on a local chain**: run `npx hardhat node` in `../secret-empires` (it deploys the contract), then
start the client with `VITE_CHAIN_ID=31337` and the deployed address. On chain 31337 the page uses Zama's
mock FHE, which the Hardhat node serves, instead of the relayer. Point your wallet at `http://127.0.0.1:8545`.

```bash
VITE_CHAIN_ID=31337 VITE_CONTRACT_ADDRESS=0x5FbDB2315678afecb367f032d93F642f64180aa3 npm run dev
```

## Layout

| Path | What it is |
| --- | --- |
| `src/rules.ts` | Prices, rents, seats and the buy window. Keep in step with `SecretEmpires.sol`. |
| `src/engine/types.ts` | The `Engine` interface the UI talks to, plus the events it animates. |
| `src/engine/local.ts` | Practice mode: rules and bots in the browser (includes raids). |
| `src/engine/chain.ts` | Online mode: lobby calls, `takeTurn` with an encrypted buy offset, raids, skipping idle seats, and the end (`computeScore` ×4, `reveal`, `finalize` with the decryption proof). Polls the chain, replays `TurnTaken` / `Raid` logs as animations, and decrypts your own balance, deeds and receipts. |
| `src/chain/abi.ts` | Contract ABI. `npm run sync-abi` copies the real one from `../secret-empires/artifacts` after `npm run compile` there. |
| `src/chain/fhe.ts` | Relayer SDK (or the mock on chain 31337): encrypt the buy, user-decrypt with one signature a day, public-decrypt raid verdicts and the reveal. |
| `src/scene/world.ts` | The harbor camera, walking characters, route previews, coins and ownership flags. |
| `src/scene/harbor.ts` | The modeled waterfront, textured buildings, windmill and animated sea. |
| `src/ui/hud.ts`, `src/main.ts` | Seats, feed, toasts, plot tags, and the bottom panel for each phase. |

## Online play: what to know

- **No wallet? Sign in with email.** With `VITE_WEB3AUTH_CLIENT_ID` set, the lobby offers Web3Auth (MetaMask Embedded
  Wallets) sign-in. A new player whose wallet holds under 0.001 ETH gets 0.003 Sepolia ETH from `/api/faucet`, a Vercel
  Function that verifies their Web3Auth identity token (ES256, Web3Auth's JWKS, issuer, and the client ID as audience)
  before sending. Configure it with the server-side variables listed in `.env.example`.
- **Gas is priced by the page**, from the latest block, because wallets suggested ~1,000 times Sepolia's real price.
- **Moves are encrypted ahead.** Zama's SDK starts when the online table opens (about 40 s on Sepolia), and all seven
  buy choices are encrypted in one shuffled input while the other seats play, so confirming a move doesn't wait for
  the ~10 s input proof.

- **Bot seats need the bot runner.** `fillWithBots` seats the operator, and only the operator can call `botTurn`.
  Run `npx hardhat bots --network <network>` in `../secret-empires` (see its README) while games are played.
  Without it, each bot seat waits out its 120 seconds and then anyone at the table can press **Skip this turn**
  (the seat walks one stop and buys nothing).
- **Raids show only the verdict.** The contract makes the hit/miss public; the loot and the slander fine stay
  inside sealed balances, so the flash says "its sealed vault" or "a slander fine" instead of a number.
- **The end takes six transactions.** After round 6, **Reveal the map** sends whatever is still missing:
  `computeScore` for each seat, `reveal`, then `finalize` with Zama's proof. Anyone can do it; the page
  skips steps another player already did. The final tally shows scores and deeds; cash and vaults stay sealed.
- **Rent receipts.** `lastIncome` says how much rent you earned since your last turn, not on which plot,
  so on chain the notice reads "A rival visited your property" without a shop name.
- After changing the contract, run `npm run compile` in `../secret-empires`, then `npm run sync-abi` here.

## Browser playtests

Install Chromium once with `npx playwright install chromium`, then run `npm run playtest`. The suite builds and serves the production client locally and plays a complete practice match at desktop and phone sizes. It also checks guide replay, keyboard plot inspection, direct entry to the 3D harbor, camera controls and turn handling when WebGL is unavailable. To use an existing Chromium installation, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable.

`npm run playtest:chain` plays a full online game through the page against the real contract on a local
Hardhat node: create a table, seat bots, a secret buy, a raid, a skipped seat, then scoring, reveal and
finalize. It starts the node and a dev server itself; the bot turns are sent by the test as the operator,
and the page's wallet is a test-only shim that forwards to the node's unlocked accounts. To test with the
real bot runner instead, start `npx hardhat node` and `npx hardhat bots --network localhost` yourself, then
run `EXTERNAL_BOTS=1 npm run playtest:chain`.
