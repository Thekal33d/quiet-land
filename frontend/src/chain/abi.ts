// ABI of SecretEmpires.sol. `npm run sync-abi` copies it into abi.generated.json from the Hardhat
// artifacts; this hand-written copy is only used if that file is empty. Run sync-abi after contract changes.

import generated from './abi.generated.json';

const FALLBACK = [
  'function createGame() returns (uint256)',
  'function join(uint256 gameId)',
  'function fillWithBots(uint256 gameId)',
  'function takeTurn(uint256 gameId, uint8 steps, bytes32 buyOffset, bytes proof)',
  'function botTurn(uint256 gameId)',
  'function skipTurn(uint256 gameId)',
  'function raid(uint256 gameId, uint8 plot, uint8 accused)',
  'function computeScore(uint256 gameId, uint8 seat)',
  'function reveal(uint256 gameId)',
  'function finalize(uint256 gameId, bytes abiEncodedClearValues, bytes decryptionProof)',
  'function getEnd(uint256 gameId) view returns (uint8 scored, bool revealed, bool finalized, uint8 winner, uint64[4] finalScore, uint8[16] finalOwner)',
  'function getRevealHandles(uint256 gameId) view returns (bytes32[])',
  'function getLastRaidHit(uint256 gameId) view returns (bytes32)',
  'function gameCount() view returns (uint256)',
  'function getGame(uint256 gameId) view returns (uint8 status, address creator, address[4] players, bool[4] isBot, uint8 seatsTaken, uint8[4] pos, uint8 turn, uint64 turnDeadline, bool raidUsed)',
  'function getTraffic(uint256 gameId) view returns (uint16[16])',
  'function getSeatHandles(uint256 gameId, uint8 seat) view returns (bytes32 balance, bytes32 deeds, bytes32 lastRent, bytes32 lastIncome, bytes32 lastBuyOk)',
  'function getPlotHandles(uint256 gameId, uint8 plot) view returns (bytes32 owner, bytes32 vault)',
  'event GameCreated(uint256 indexed gameId, address indexed creator)',
  'event PlayerJoined(uint256 indexed gameId, uint8 seat, address player, bool isBot)',
  'event GameStarted(uint256 indexed gameId)',
  'event TurnTaken(uint256 indexed gameId, uint8 seat, uint8 steps, uint8 newPos, uint8 nextTurn)',
  'event GameOver(uint256 indexed gameId)',
  'event Raid(uint256 indexed gameId, uint8 raider, uint8 plot, uint8 accused, bytes32 hit)',
  'event TurnSkipped(uint256 indexed gameId, uint8 seat)',
  'event ScoreComputed(uint256 indexed gameId, uint8 seat)',
  'event Revealed(uint256 indexed gameId, bytes32[] handles)',
  'event Finalized(uint256 indexed gameId, uint8 winner, uint64[4] scores, uint8[16] owners)',
];

export const ABI: readonly unknown[] = Array.isArray(generated) && generated.length ? generated : FALLBACK;

/** Mirrors `enum Status` in the contract. */
export const STATUS = ['None', 'Lobby', 'Playing', 'Scoring', 'Finished'] as const;
