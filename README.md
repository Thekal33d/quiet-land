# Quiet Land: Secret Empires

> **This project is not audited, endorsed or operated by Zama. Use at your own risk.**
> It runs on the Sepolia testnet only. Test ETH has no value.

**Own land nobody knows is yours. Raid the land you think belongs to someone else.**

Secret Empires is a 4-player confidential board game built on Zama's FHEVM and live on Sepolia. Everyone secretly
buys shops around a harbor. Rent flows to owners nobody can see. Anyone can raid a shop by accusing a player of owning
it: the contract compares the encrypted owner with the accusation and reveals **only yes or no**. After six rounds the
map flips, every deed is decrypted, and the contract checks the decryption proof on-chain before it names the winner.

Entry for the Zama Developer Program, Mainnet Season 5: Confidential Gaming.

| | |
|---|---|
| **Play** | **[quietlands.vercel.app](https://quietlands.vercel.app)** |
| Contract (Sepolia) | [`0x1eddDf3Ca46b7BeD10aDE9a2ae314157b6f59Fe4`](https://sepolia.etherscan.io/address/0x1eddDf3Ca46b7BeD10aDE9a2ae314157b6f59Fe4), source verified on [Sourcify](https://sourcify.dev/#/lookup/0x1eddDf3Ca46b7BeD10aDE9a2ae314157b6f59Fe4) |
| Bot operator | [`0xe5fAFc68e52616B964907659dBcbe20825d46083`](https://sepolia.etherscan.io/address/0xe5fAFc68e52616B964907659dBcbe20825d46083) (runs 24/7, plays the bot seats) |
| Tests | 30 Hardhat tests in the mock FHEVM, plus browser playtests of a full game |
| Proof it works | Full games played on Sepolia, every transaction with gas and HCU: [`sepolia-measurements.md`](secret-empires/docs/sepolia-measurements.md) |

## Try it in two minutes

1. Open **[quietlands.vercel.app](https://quietlands.vercel.app)** and press **Play online**.
2. **Sign in with email or Google.** A game wallet is created for you (MetaMask Embedded Wallets). No extension, no
   seed phrase. Already have MetaMask on Sepolia? Use **I have MetaMask** instead.
3. **Get free test ETH** with one click. The page's faucet verifies your sign-in token and sends 0.003 Sepolia ETH.
4. **Play now against 3 bots.** Pick 1, 2 or 3 steps, optionally pick a shop to buy in secret, and seal the move.
   The bots are played by a server that can move them but cannot read their cash or deeds.
5. Raid a rival when you think you know what they own. After round 6, the map is revealed and proof-checked.

Refreshing the page brings you back to your table. **Invite friends to a new table** gives a link to share.
**Practice solo** runs the same rules in the browser with no wallet, and **The story** and **How to play** explain the
game with animated miniatures of the real controls.

## What makes it a confidential game

- **Ownership is secret.** Each plot's owner is an `euint8`; nobody, including the operator, can read it until the end.
- **Buying is secret.** Your buy choice is an encrypted input. Every turn touches the same storage slots, emits the
  same events and runs the same FHE operations whether you bought, failed to buy or passed, so storage, events and
  gas don't reveal it (checked by a test, below).
- **Rent is secret.** It is paid from encrypted balances, and all three other seats are credited every turn, so
  nobody learns who was paid.
- **Raids reveal one bit.** `eq(owner, accused)` is the only value made public, through Zama's public decryption.
- **The end is verifiable.** Scores and the ownership map are publicly decrypted, and `finalize` checks the KMS
  signatures with `FHE.checkSignatures` before the winner is stored.
- **Bots can't cheat.** A bot's buy uses `FHE.randEuint8`, and bot seats get no ACL grants.

## Why it needs FHE

If ownership were public, nobody would ever pay rent: everyone would walk around everyone else's land, and a raid
would be a formality. The game only works if the contract can enforce purchases, rent and raids on data that no
player, not even the bot operator, can read. FHE lets the contract do exactly that: it compares, adds and moves
encrypted values, and decrypts only what the rules say should become public.

## How to play

| Rule | Value |
|---|---|
| Seats | 4. Empty seats can be filled with bots by the table's creator |
| Board | 16 plots in a ring. Plot 0 is Town Square and can't be bought |
| Start cash | 1,000 each. The start is public; every balance after that is encrypted |
| Salary | +100 when you pass or land on Town Square |
| Move | Choose 1, 2 or 3 steps. Positions are public |
| Secret buy | Optional, on every move: one plot among the 6 ahead of you, at its price. Nobody can tell whether you bought, or what. The buy fails quietly if the plot is taken or you can't afford it |
| Rent | Land on someone else's plot and you pay its rent (about 30% of the price), capped at what you have. Nobody learns who got paid |
| Foot traffic | A public count of landings per plot, so everyone can guess which plots earn the most |
| Raid | Optional, before moving, once per turn, costs 100. Name a plot and a player |
| Raid hit | You take the deed, plus the rent that plot has earned (its vault), taken from the old owner and capped at their balance |
| Raid miss | You pay the accused 150 for slander, capped at your balance |
| Turn timer | 120 s. After that anyone may skip the idle seat: it walks 1 step and buys nothing |
| Length | 6 rounds = 24 turns |
| Score | Cash + the price of each plot you own + the rent those plots have earned |
| End | Scores and the full ownership map are decrypted publicly and checked on-chain |

| # | Plot | Price | Rent | | # | Plot | Price | Rent |
|---|---|---|---|---|---|---|---|---|
| 0 | Town Square | – | – | | 8 | Tailor | 160 | 50 |
| 1 | Bakery | 120 | 40 | | 9 | Cinema | 240 | 70 |
| 2 | Docks | 260 | 80 | | 10 | Library | 130 | 40 |
| 3 | Market | 180 | 50 | | 11 | Garage | 190 | 60 |
| 4 | Arcade | 220 | 70 | | 12 | Diner | 150 | 50 |
| 5 | Mill | 140 | 40 | | 13 | Florist | 110 | 30 |
| 6 | Chapel | 300 | 90 | | 14 | Barber | 170 | 50 |
| 7 | Forge | 200 | 60 | | 15 | Hotel | 280 | 80 |

## What is encrypted

| Data | Type | Who can read it | When |
|---|---|---|---|
| Owner of each plot | `euint8` (0 = nobody, 1–4 = seat + 1) | Nobody | Until the end reveal |
| Rent earned by each plot (vault) | `euint64` | Nobody | Until the end reveal (as part of the scores) |
| Your balance | `euint64` | You | Any time |
| Your deeds | `euint16` bitmap | You | Any time |
| Rent you paid on your last turn | `euint64` | You | After your turn |
| Rent you received since your last turn | `euint64` | You | Any time |
| Whether your last buy went through | `ebool` | You | After your turn |
| Your buy choice | `externalEuint8` input (0 = no buy, 1–6 = plots ahead) | Nobody | Never |
| A bot's buy choice | `FHE.randEuint8(8)` | Nobody, not even the operator | Never |
| Raid verdict | `ebool` | Everyone | Right after the raid |
| Final scores and ownership map | `euint64`, `euint8` | Everyone | After `reveal`; checked on-chain by `finalize` |

Players get `FHE.allow` on their own balance, deeds and three receipts only. Bot seats get no grants at all: the
operator can move a bot but can't read its cash or deeds (checked on Sepolia, where the relayer refuses the operator's
decryption of a bot balance).

## What leaks, on purpose

- **Positions and steps are public.** Movement must be checkable, and choosing where to walk is the strategy.
- **When you pay rent, you learn the plot is owned**, but not by whom. That is the clue that makes raids possible.
- **A failed buy tells you the plot is taken** or that you couldn't afford it. You don't learn by whom.
- **When you receive rent, you learn someone landed on one of your plots.** Positions are public, so you can work out
  which one. Nobody else learns anything: every seat's balance is rewritten on every turn.
- **A raid reveals one yes or no.** A hit also makes the new owner public (the raider), and a miss tells everyone
  the accused didn't own that plot. That is the dramatic moment, and it's intended. The loot, the fine and the fee
  stay inside the sealed balances.
- **Foot traffic is public.** It points at the plots that earn most, which makes them raid targets.
- **Bot steps come from public pseudo-randomness** (`keccak256(prevrandao, timestamp, gameId, turn) % 3 + 1`). Steps
  are public anyway, so this is fine on testnet; the bot's *buy* uses Zama's encrypted randomness.
- **Skipped turns are public** (`TurnSkipped`): the seat ran out of time.

### Every turn has the same shape

Whether you bought, failed to buy or didn't try, and whoever got the rent, a turn touches the same storage slots,
emits the same events and runs the same encrypted operations in the same order. The buy loop always visits all six
plots ahead, the rent step always credits all three other seats (with zero for those who don't own the plot), and
landing on Town Square runs a same-shape branch. The test `every buy outcome produces a turn with the same shape`
plays four hidden outcomes and checks that the event list, the full list of FHE operations, HCU and depth are
identical. Gas differs by a few hundred units only through calldata, because the encrypted input handle is random
bytes; it does not depend on the hidden choice. Raid hits and misses are checked the same way.

## Architecture

```
 Browser (frontend/)                         Sepolia
 ┌──────────────────────────┐   takeTurn(steps, encrypted offset, proof)   ┌──────────────────────────────┐
 │ Vite + TypeScript +      │ ───────────────────────────────────────────▶ │ SecretEmpires.sol            │
 │ three.js harbor          │   raid / skipTurn / computeScore / reveal /  │  many games, keyed by gameId │
 │ ethers + Zama relayer SDK│   finalize(values, proof)                    │  public: seats, positions,   │
 │  · encrypt the buy       │ ◀─────────────────────────────────────────── │   turn, traffic, results     │
 │  · user-decrypt receipts │   events: TurnTaken, Raid(hit handle), ...   │  encrypted: owners, vaults,  │
 │  · public-decrypt raids  │                                              │   balances, deeds, receipts  │
 │    and the reveal        │                                              └──────────────┬───────────────┘
 └───────────┬──────────────┘                                                             │ FHE ops, ACL
             │ encrypt / decrypt (EIP-712 signed)                                         ▼
             ▼                                                                Zama coprocessors + KMS
      Zama relayer ◀────────────────────────────────────────────────────────── (decryption proofs)
                                                     ▲
 Bot runner (secret-empires/tasks/bots.ts) ──────────┘ botTurn, bot raids, skipTurn on idle seats,
   holds the operator key                              and score → reveal → finalize when a game ends
```

### Contract: `secret-empires/contracts/SecretEmpires.sol`

| Function | What it does |
|---|---|
| `createGame()` | Opens a lobby; the caller takes seat 0 |
| `join(gameId)` | Takes the next free seat; the 4th seat starts the game |
| `fillWithBots(gameId)` | Creator only: remaining seats become bots and the game starts with an encrypted 1,000 each |
| `takeTurn(gameId, steps, externalEuint8 buyOffset, proof)` | Secret buy, public move, encrypted rent |
| `botTurn(gameId)` | Operator only: the same turn, with the buy offset from `FHE.randEuint8(8)` (0 and 7 mean no buy) |
| `raid(gameId, plot, accused)` | One encrypted comparison; every outcome applied with `select`; the verdict made publicly decryptable |
| `skipTurn(gameId)` | Anyone, after the deadline: the idle seat walks 1 step with an encrypted "no buy" |
| `computeScore(gameId, seat)` | After round 6, once per seat (split per seat to stay well inside the HCU limit) |
| `reveal(gameId)` | Makes the 4 scores and 16 owners publicly decryptable, in a fixed order |
| `finalize(gameId, abiEncodedClearValues, decryptionProof)` | `FHE.checkSignatures` against the same 20 handles in the same order, then stores the scores, the map and the winner; works once |

**A turn under FHE.** For each of the six plots ahead (Town Square skipped, which depends only on the public
position): `doBuy = eq(offset, k) AND eq(owner, 0) AND ge(balance, price)`, then `owner`, `deeds` and the cost are
updated with `select`. The move and salary are public. Rent on the landing plot: `owed = ne(owner, 0) AND
ne(owner, me)`, `due = select(owed, min(balance, rent), 0)`, then each of the three other seats is credited
`select(eq(owner, seat + 1), due, 0)`. Every subtraction is guarded by `min` or `select(ge(...))`, because `FHE.sub`
wraps below zero.

**A raid.** `hit = eq(owner[plot], accused + 1)`. The fee, `loot = select(hit, min(vault, balance[accused]), 0)`
and `fine = select(hit, 0, min(balance[me], 150))` are applied to both balances; owner, vault and both deed maps
move with `select`. Only `hit` is made publicly decryptable and emitted as a handle in the `Raid` event. The whole
raid is one transaction with no callback.

**The end.** `computeScore` sums `balance + Σ select(eq(owner[p], seat + 1), vault[p] + price[p], 0)` as a pairwise
tree to keep the dependency depth low. `reveal` publishes the handles; anyone fetches the clear values and proof
from the relayer; `finalize` checks the proof on-chain. The frontend shows the result only after `finalize` confirms.

### Bot runner: `secret-empires/tasks/bots.ts`

A Hardhat task that holds the operator key and plays every bot seat: it calls `botTurn`, sometimes raids first
(from round 2, a 20% chance by default, aimed at a busy plot and a random rival), skips idle people 15 s after their
deadline, and scores, reveals and finalizes ended games. It waits for each transaction to show up on the RPC before
reading again, and remembers how far each game has got, so a lagging load-balanced RPC can't make it act twice.

### Frontend: `frontend/`

Vite, TypeScript, three.js, ethers and `@zama-fhe/relayer-sdk`. A modeled harbor with walking characters, route
previews, coins, raid spotlights and the end-of-game map flip. **Practice solo** runs the whole game in the browser
against bots, with no wallet. **Play online** creates or joins a table, encrypts the buy, decrypts your own
receipts with one signature a day, animates every public event, and runs the ending. New players sign in with
email or Google through MetaMask Embedded Wallets (Web3Auth), and `frontend/api/faucet.ts`, a Vercel Function,
verifies their Web3Auth identity token (ES256 against Web3Auth's published keys, with the client ID as audience)
before sending free Sepolia ETH. A table is remembered across refreshes. See
[`frontend/README.md`](frontend/README.md).

## HCU and gas on Sepolia

Measured on Sepolia over a full game (33 transactions). Zama's limits per transaction: 20,000,000 HCU and
5,000,000 HCU of depth. The mock in the Hardhat tests reports the same HCU as Sepolia.

| Call | Txs | Gas (max) | HCU (max) | % of HCU limit | Depth (max) |
|---|---|---|---|---|---|
| `createGame` | 1 | 459,809 | 0 | 0% | 0 |
| `fillWithBots` | 1 | 7,469,266 | 160 | 0% | 32 |
| `takeTurn` | 6 | 4,791,815 | 6,010,416 | 30% | 1,752,000 |
| `botTurn` | 18 | 4,120,298 | 6,033,416 | 30% | 1,752,000 |
| `raid` | 1 | 1,827,222 | 1,775,064 | 9% | 679,000 |
| `computeScore` | 4 | 1,496,642 | 6,075,032 | 30% | 836,000 |
| `reveal` | 1 | 2,464,696 | 0 | 0% | 0 |
| `finalize` | 1 | 684,024 | 0 | 0% | 0 |

No call needed the fallbacks (a smaller buy range, or splitting the score), so the buy window stays at 6 plots.

Off-chain, through Zama's relayer: a raid verdict (one `ebool`) decrypts publicly in about 4 s; the 20-handle end
reveal with its proof in about 13 s; each private receipt in about 4 s.

**Played on Sepolia.** Game 1: one person against 3 bots, six rounds, one raid, then a proof-checked
[`finalize`](https://sepolia.etherscan.io/tx/0x6fc9069aa3b7960fad3feabca286842381de15ae1e708bc2b3d7b5fe51c7d3a1).
Game 2: the bot runner alone, with six raids (two hits) and six skipped turns, ending in
[`finalize`](https://sepolia.etherscan.io/tx/0xade349a50ac70503adf89db036b64e18cd33fa27227825370eb1859c01d553c4).
Every transaction is listed in [`docs/sepolia-measurements.md`](secret-empires/docs/sepolia-measurements.md).

## How to run

Node 20 or later.

### Contract tests

```bash
cd secret-empires
npm install
npx hardhat test
```

30 tests in Hardhat's mock FHEVM: buying, failed and empty buys, rent, salary, rent with too little cash, raid hits
and misses with their caps, the same-shape checks, ACL (another wallet can't decrypt your numbers), skipping,
bots, scoring, `finalize` rejecting a wrong proof, a wrong handle order and a second call, a full 24-turn game
checked against a reference model, and the bot runner.

### Deploy

```bash
cd secret-empires
npx hardhat vars set PRIVATE_KEY
npx hardhat deploy --network sepolia
```

The deployer becomes the bot operator unless the `BOT_OPERATOR` environment variable is set. Sepolia uses the
public RPC `ethereum-sepolia-rpc.publicnode.com` unless you set another with `npx hardhat vars set SEPOLIA_RPC_URL`.
To verify the source on Sourcify (no Etherscan key needed):
`npx ts-node scripts/sourcify-verify.ts <address>`.

### Bot runner

```bash
cd secret-empires
npx hardhat bots --network sepolia
```

It plays every game on the contract until stopped. Options: `--game <id>` to follow one game, `--raid <0..1>` for
the raid chance, `--skip <seconds>` for the grace before skipping a person (`-1` = never), `--noFinish` to leave
the ending to players, and `--once` to play what is pending and exit. The key in `PRIVATE_KEY` must be the
contract's bot operator.

To keep it running on a server, use the systemd service in [`secret-empires/ops/`](secret-empires/ops/README.md).

### Web app

```bash
cd frontend
npm install
cp .env.example .env    # set VITE_CONTRACT_ADDRESS=0x1eddDf3Ca46b7BeD10aDE9a2ae314157b6f59Fe4
npm run dev
```

The live build is at [quietlands.vercel.app](https://quietlands.vercel.app) (Vercel, root directory `frontend`).
Practice works without a wallet. **Play online** needs `VITE_WEB3AUTH_CLIENT_ID` for email sign-in (or MetaMask, or
another EIP-1193 wallet, on Sepolia), and the bot runner if the table has bots (it runs on a server for the live
site). The faucet's server-side variables are listed in `frontend/.env.example`. Browser playtests: `npm run playtest` (practice, at desktop and phone
sizes) and `npm run playtest:chain` (a full online game against the real contract on a local Hardhat node).

## How it scales

- **Today: quick 4-seat matches.** Games are isolated, so thousands of players simply means thousands of tables.
  The cost of a turn doesn't depend on how many games exist.
- **Next: one persistent city.** Owners become encrypted addresses (`eaddress`) instead of seat numbers. Rent goes
  only into each plot's vault, and owners collect with `collect(plotList)`, listing decoy plots too; the contract
  pays out only where the encrypted owner matches the caller. No move ever loops over players, so the cost per move
  stays flat however many people play.
- **Practical limits.** Each encrypted move takes seconds to settle, encrypted operations cost more on mainnet, and
  the coprocessors' capacity caps throughput. Sponsored gas and session keys would remove the wallet pop-ups.

## Repository

```
secret-empires/                 Hardhat project (from Zama's fhevm-hardhat-template)
  contracts/SecretEmpires.sol   the game
  test/SecretEmpires.ts         mock-FHEVM tests and a reference model
  test/BotRunner.ts             bot runner tests
  tasks/bots.ts                 bot runner (Hardhat task)
  deploy/deploy.ts              deployment
  scripts/                      Sepolia game script, measurements, Sourcify verification
  docs/sepolia-measurements.md  gas, HCU and every Sepolia transaction
frontend/                       the web game (Vite, three.js, Zama relayer SDK)
  api/faucet.ts                 free test ETH for signed-in players (Vercel Function)
```

## Disclaimer

This project is not audited, endorsed or operated by Zama. Use at your own risk.

It is a testnet game built for a bounty. The contract has not been audited, and nothing in it holds real value.
