# Sepolia measurements

Contract: [`0x1eddDf3Ca46b7BeD10aDE9a2ae314157b6f59Fe4`](https://sepolia.etherscan.io/address/0x1eddDf3Ca46b7BeD10aDE9a2ae314157b6f59Fe4) (source verified on [Sourcify](https://sourcify.dev/#/lookup/0x1eddDf3Ca46b7BeD10aDE9a2ae314157b6f59Fe4)). Game 1: one person (seat 0) against 3 bots, 6 rounds, then score, reveal and a proof-checked finalize.

Limits per transaction: 20,000,000 HCU and 5,000,000 HCU depth.

| Call | Txs | Gas (max) | HCU (max) | % of HCU limit | Depth (max) | Example |
|---|---|---|---|---|---|---|
| `createGame` | 1 | 459,809 | 0 | 0% | 0 | [tx](https://sepolia.etherscan.io/tx/0xf7934b85a2ee0321757ca5c689024b6abdbbcd73f658fdab871c0274172665e2) |
| `fillWithBots` | 1 | 7,469,266 | 160 | 0% | 32 | [tx](https://sepolia.etherscan.io/tx/0xba198b1b8d67505292b900ce262da598cd7827e46c301bc7b3205ebcc05625ed) |
| `takeTurn` | 6 | 4,791,815 | 6,010,416 | 30% | 1,752,000 | [tx](https://sepolia.etherscan.io/tx/0x1977a7619d247a6f2ce378f608c8bd0b3eeb864f6749765579e3549e15796f20) |
| `botTurn` | 18 | 4,120,298 | 6,033,416 | 30% | 1,752,000 | [tx](https://sepolia.etherscan.io/tx/0x519c984755b5dfb892959a96b251c98b2c361ba517ded3aa6d949a8ad53591e1) |
| `raid` | 1 | 1,827,222 | 1,775,064 | 9% | 679,000 | [tx](https://sepolia.etherscan.io/tx/0xcd41c5f1c353efacda3aac844f274d067314e7e0b1492dc264f14612a95aa067) |
| `computeScore` | 4 | 1,496,642 | 6,075,032 | 30% | 836,000 | [tx](https://sepolia.etherscan.io/tx/0x0331a07fcc897ffa1a613361f03d162b5bdfe6c9413cb31bc94b523e8898ba86) |
| `reveal` | 1 | 2,464,696 | 0 | 0% | 0 | [tx](https://sepolia.etherscan.io/tx/0x6c5f9944ba75567ebe8d4cb40eea75ae54ab6358765e40f25798a0a6b1508616) |
| `finalize` | 1 | 684,024 | 0 | 0% | 0 | [tx](https://sepolia.etherscan.io/tx/0x6fc9069aa3b7960fad3feabca286842381de15ae1e708bc2b3d7b5fe51c7d3a1) |

Off-chain timings through Zama's relayer:

- Raid result, public decryption of one `ebool`: 4.1 s (plot 2, accused seat 1: miss)
- End reveal, public decryption of 20 handles with proof: 12.9 s
- Private receipt, 5 user decryptions by seat 0: 19.8 s (about 4 s each; batch them in the frontend)

Final (verified on-chain by `finalize`): winner seat 1; scores 950, 1370, 1040, 840; owners by plot `0,0,0,1,2,2,0,3,2,4,4,0,2,2,0,3` (0 = nobody, n = seat n-1).

## All transactions

| # | Call | Gas | HCU | Tx |
|---|---|---|---|---|
| 1 | createGame | 459,809 | 0 | [0xf7934b85…](https://sepolia.etherscan.io/tx/0xf7934b85a2ee0321757ca5c689024b6abdbbcd73f658fdab871c0274172665e2) |
| 2 | fillWithBots | 7,469,266 | 160 | [0xba198b1b…](https://sepolia.etherscan.io/tx/0xba198b1b8d67505292b900ce262da598cd7827e46c301bc7b3205ebcc05625ed) |
| 3 | takeTurn seat 0 round 1 (steps 2) | 4,791,815 | 6,010,416 | [0x1977a761…](https://sepolia.etherscan.io/tx/0x1977a7619d247a6f2ce378f608c8bd0b3eeb864f6749765579e3549e15796f20) |
| 4 | botTurn seat 1 round 1 | 4,109,278 | 6,033,416 | [0x519c9847…](https://sepolia.etherscan.io/tx/0x519c984755b5dfb892959a96b251c98b2c361ba517ded3aa6d949a8ad53591e1) |
| 5 | botTurn seat 2 round 1 | 4,109,282 | 6,033,416 | [0x6da81a0f…](https://sepolia.etherscan.io/tx/0x6da81a0f1ffa8541a25cd7c87b46ef57d1a52cc804a6084af2ccb0c53e1aa2ac) |
| 6 | botTurn seat 3 round 1 | 4,109,282 | 6,033,416 | [0x8a707c4f…](https://sepolia.etherscan.io/tx/0x8a707c4fe556c2a166ec42135e66c2b2bd001113238ad0af1760ae1aae93b7b9) |
| 7 | takeTurn seat 0 round 2 (steps 3) | 4,615,967 | 6,010,416 | [0x43625608…](https://sepolia.etherscan.io/tx/0x43625608a9449a41998a1f1f5b8d4c4fe04cf66fac6bf880b75fa2d1b9f0d438) |
| 8 | botTurn seat 1 round 2 | 4,109,282 | 6,033,416 | [0x808e2b7a…](https://sepolia.etherscan.io/tx/0x808e2b7a97dd14ae713dce6664b5320984eb1ede0b2e8b5e564e18eb76197a5c) |
| 9 | botTurn seat 2 round 2 | 4,109,282 | 6,033,416 | [0xbf30453c…](https://sepolia.etherscan.io/tx/0xbf30453c5ba54fd8c9e00d554ab8c3917edad04464e40191635947d60c1dce3d) |
| 10 | botTurn seat 3 round 2 | 4,109,282 | 6,033,416 | [0x5be95b4e…](https://sepolia.etherscan.io/tx/0x5be95b4e386cd9fc7ce7afbc9946e779d8d6bc4a48ab03f936c465e7487e7709) |
| 11 | raid plot 2 accuse seat 1 | 1,827,222 | 1,775,064 | [0xcd41c5f1…](https://sepolia.etherscan.io/tx/0xcd41c5f1c353efacda3aac844f274d067314e7e0b1492dc264f14612a95aa067) |
| 12 | takeTurn seat 0 round 3 (steps 1) | 4,612,351 | 6,010,416 | [0x9bed9e28…](https://sepolia.etherscan.io/tx/0x9bed9e28ccc3ecb306d7c99181411fd906eae551c85e7b7867b8b37a3a998df9) |
| 13 | botTurn seat 1 round 3 | 4,109,282 | 6,033,416 | [0x9cfbeff2…](https://sepolia.etherscan.io/tx/0x9cfbeff22986dd6b365b280416642e92c8bd4f50a14d6508aca370b93204be45) |
| 14 | botTurn seat 2 round 3 | 4,109,282 | 6,033,416 | [0x3cf9b42c…](https://sepolia.etherscan.io/tx/0x3cf9b42c60eada87bac40194a0bd2f899b89bff37ace9bcc4a24b14ae08e02da) |
| 15 | botTurn seat 3 round 3 | 4,109,282 | 6,033,416 | [0x5b7feec5…](https://sepolia.etherscan.io/tx/0x5b7feec5832f66297074216cde51adb67f042734704928a4f1eefa317f9f2826) |
| 16 | takeTurn seat 0 round 4 (steps 3) | 4,617,979 | 6,010,416 | [0xe53c2888…](https://sepolia.etherscan.io/tx/0xe53c288844073d4d2241011d67be4d8d7167cf280b6d84998d5175ad463583b2) |
| 17 | botTurn seat 1 round 4 | 4,109,278 | 6,033,416 | [0x63b20e33…](https://sepolia.etherscan.io/tx/0x63b20e33cbcb0189ce6998288b8a84a719bf5c7620b9edc268e98c893db87e13) |
| 18 | botTurn seat 2 round 4 | 4,109,282 | 6,033,416 | [0x3426466d…](https://sepolia.etherscan.io/tx/0x3426466df8aa56dc9903d4f2d84785d192955122ce9693cb0c06b99b214ebbc1) |
| 19 | botTurn seat 3 round 4 | 4,109,282 | 6,033,416 | [0xe46aa50a…](https://sepolia.etherscan.io/tx/0xe46aa50a50adf0e0d333a545c308b3ea915712e239fa96e45ca4a74dc3b38caa) |
| 20 | takeTurn seat 0 round 5 (steps 2) | 4,613,979 | 6,010,416 | [0xab2ed806…](https://sepolia.etherscan.io/tx/0xab2ed806f355b11feee288db0e193551b16a984aeaa2aa01520ad5995b9de105) |
| 21 | botTurn seat 1 round 5 | 4,109,282 | 6,033,416 | [0x568b28c2…](https://sepolia.etherscan.io/tx/0x568b28c286cd83cbe95024e4745bf34f61716ad8e0ba16ce50d649a383bc5f20) |
| 22 | botTurn seat 2 round 5 | 4,109,282 | 6,033,416 | [0x7b84ca6f…](https://sepolia.etherscan.io/tx/0x7b84ca6f5ae97dba7e9239989656743be839e971ad25684cc0b2ced9598fbb46) |
| 23 | botTurn seat 3 round 5 | 4,109,282 | 6,033,416 | [0xec98c978…](https://sepolia.etherscan.io/tx/0xec98c978f927a3ad7644af2ab9ddaf2898874a89080efef39c49ec88e9f46682) |
| 24 | takeTurn seat 0 round 6 (steps 3) | 4,309,078 | 5,377,352 | [0x19b004f9…](https://sepolia.etherscan.io/tx/0x19b004f991743ec85513de0afd2f0cdaf6730a3a038c8d788d9dafa165813156) |
| 25 | botTurn seat 1 round 6 | 3,800,378 | 5,400,352 | [0xcfecadb5…](https://sepolia.etherscan.io/tx/0xcfecadb51d4d91ac21ce312528abab6a52e0667ab88178bf56052cbf9acefabc) |
| 26 | botTurn seat 2 round 6 | 3,800,382 | 5,400,352 | [0x27c7ed81…](https://sepolia.etherscan.io/tx/0x27c7ed81bb56398a7c71978af488d1d36cf019da7634412e0da67e12df5d4fd0) |
| 27 | botTurn seat 3 round 6 | 4,120,298 | 6,033,416 | [0x725f4d25…](https://sepolia.etherscan.io/tx/0x725f4d2541aafd09ed0f7c516b851bed936315dca32ccb9c2b85d4220f48f420) |
| 28 | computeScore seat 0 | 1,496,642 | 6,075,032 | [0x0331a07f…](https://sepolia.etherscan.io/tx/0x0331a07fcc897ffa1a613361f03d162b5bdfe6c9413cb31bc94b523e8898ba86) |
| 29 | computeScore seat 1 | 1,398,734 | 6,075,032 | [0x378c98d4…](https://sepolia.etherscan.io/tx/0x378c98d437a56300529f931fdcd166daeb3657f2805677aeca54d58bce0d6624) |
| 30 | computeScore seat 2 | 1,398,738 | 6,075,032 | [0x6c0207be…](https://sepolia.etherscan.io/tx/0x6c0207be2fb7b476c64023003d95773e8e082b7d5acfa35796a5d08dabc059b5) |
| 31 | computeScore seat 3 | 1,398,734 | 6,075,032 | [0xb17c3515…](https://sepolia.etherscan.io/tx/0xb17c3515cfc81a550b87a1914a5b0e8a9b203066eeb1b6cda324f068dc8fe3e2) |
| 32 | reveal | 2,464,696 | 0 | [0x6c5f9944…](https://sepolia.etherscan.io/tx/0x6c5f9944ba75567ebe8d4cb40eea75ae54ab6358765e40f25798a0a6b1508616) |
| 33 | finalize | 684,024 | 0 | [0x6fc9069a…](https://sepolia.etherscan.io/tx/0x6fc9069aa3b7960fad3feabca286842381de15ae1e708bc2b3d7b5fe51c7d3a1) |

## Game 2: the bot runner alone

Run with `npx hardhat bots --network sepolia --game 2 --raid 0.3`. Seat 0 was left idle on purpose, so the runner
skipped it each round after the deadline; the 3 bots played every turn; the runner then scored, revealed and finalized.

| Raid | Plot | Accused | Result | Tx |
|---|---|---|---|---|
| seat 1 | 3 | seat 2 | **hit** | [0x9c79d3c8…](https://sepolia.etherscan.io/tx/0x9c79d3c85bb500e9bbbe4edd23cca0ea216113b24b52acbe7ce73f44be900c31) |
| seat 1 | 5 | seat 3 | **hit** | [0x40c25a81…](https://sepolia.etherscan.io/tx/0x40c25a81a3b07493ae91f9cca8d59ce35f80dfa076f4f82dedf6d515a9789ffe) |
| seat 2 | 4 | seat 1 | miss | [0xda151547…](https://sepolia.etherscan.io/tx/0xda1515475420d9944150a0ed274e7c240619146116a7ca76bbc010387c7e04a9) |
| seat 1 | 5 | seat 0 | miss | [0xa77ee45f…](https://sepolia.etherscan.io/tx/0xa77ee45f304fd54c6797cf4bff3a29fd61a706ee7dd2f8a1c022e5168db2932c) |
| seat 1 | 5 | seat 2 | miss | [0xadecf886…](https://sepolia.etherscan.io/tx/0xadecf886523f879645875d5b8c66e45f45df24cf3088ba149e396a65c92937c3) |
| seat 3 | 5 | seat 2 | miss | [0xd53ac409…](https://sepolia.etherscan.io/tx/0xd53ac409cc3f168d566665371eb11bdcf1af5427b910f6a3378ba3e2ee760d72) |

Final, verified by [`finalize`](https://sepolia.etherscan.io/tx/0xade349a50ac70503adf89db036b64e18cd33fa27227825370eb1859c01d553c4):
winner seat 1; scores 1060, 1380, 690, 560; owners by plot `0,0,0,2,0,2,0,2,2,0,2,3,4,4,0,0`. Both hits show in the map:
plots 3 and 5 end with owner 2 (seat 1). Seat 1 kept raiding plot 5 after taking it, because bots don't track
what they own; every accusation after that was a miss.
