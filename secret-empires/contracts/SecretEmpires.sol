// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint16, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Secret Empires
/// @notice A 4-seat board game where shop ownership, balances and rent flows are encrypted with FHE.
/// @dev Owners are stored as small seat numbers: 0 = nobody, 1..4 = seat + 1.
contract SecretEmpires is ZamaEthereumConfig {
    // ---------------------------------------------------------------------
    // Constants
    // ---------------------------------------------------------------------

    uint8 public constant SEATS = 4;
    uint8 public constant PLOTS = 16;
    uint8 public constant ROUNDS = 6;
    uint8 public constant TOTAL_TURNS = SEATS * ROUNDS; // 24
    uint8 public constant BUY_RANGE = 6; // plots ahead you may buy
    uint64 public constant START_CASH = 1000;
    uint64 public constant SALARY = 100;
    uint64 public constant TURN_TIME = 120; // seconds before anyone may skip an idle seat
    uint64 public constant RAID_FEE = 100;
    uint64 public constant SLANDER_FINE = 150;

    enum Status {
        None,
        Lobby,
        Playing,
        Scoring,
        Finished
    }

    struct Game {
        // public
        Status status;
        address creator;
        address[4] players;
        bool[4] isBot;
        uint8 seatsTaken;
        uint8[4] pos;
        uint8 turn; // 0..23; current seat = turn % 4, round = turn / 4
        uint64 turnDeadline;
        uint16[16] traffic;
        bool raidUsed;
        // encrypted
        euint8[16] owner;
        euint64[16] vault;
        euint64[4] balance;
        euint16[4] deeds;
        euint64[4] lastRent;
        euint64[4] lastIncome;
        ebool[4] lastBuyOk;
        ebool lastRaidHit;
        // ending
        euint64[4] score;
        uint8 scored; // bitmask of seats whose score is computed
        bool revealed;
        bool finalized;
        uint8 winner;
        uint64[4] finalScore;
        uint8[16] finalOwner;
    }

    address public immutable botOperator;
    uint256 public gameCount;
    mapping(uint256 => Game) internal _games;

    // ---------------------------------------------------------------------
    // Events and errors
    // ---------------------------------------------------------------------

    event GameCreated(uint256 indexed gameId, address indexed creator);
    event PlayerJoined(uint256 indexed gameId, uint8 seat, address player, bool isBot);
    event GameStarted(uint256 indexed gameId);
    event TurnTaken(uint256 indexed gameId, uint8 seat, uint8 steps, uint8 newPos, uint8 nextTurn);
    event GameOver(uint256 indexed gameId);
    event Raid(uint256 indexed gameId, uint8 raider, uint8 plot, uint8 accused, bytes32 hit);
    event TurnSkipped(uint256 indexed gameId, uint8 seat);
    event ScoreComputed(uint256 indexed gameId, uint8 seat);
    event Revealed(uint256 indexed gameId, bytes32[] handles);
    event Finalized(uint256 indexed gameId, uint8 winner, uint64[4] scores, uint8[16] owners);

    error BadGame();
    error BadStatus();
    error NotCreator();
    error NotOperator();
    error GameFull();
    error AlreadyJoined();
    error NotYourTurn();
    error BadSteps();
    error RaidUsed();
    error BadRaid();
    error TooEarly();
    error AlreadyScored();
    error NotReady();
    error AlreadyFinalized();

    constructor(address operator) {
        botOperator = operator;
    }

    // ---------------------------------------------------------------------
    // Plot table (rent = 30% of price, rounded to 10)
    // ---------------------------------------------------------------------

    function priceOf(uint8 plot) public pure returns (uint64) {
        // index:          0    1    2    3    4    5    6    7    8    9   10   11   12   13   14   15
        uint16[16] memory p = [uint16(0), 120, 260, 180, 220, 140, 300, 200, 160, 240, 130, 190, 150, 110, 170, 280];
        return p[plot];
    }

    function rentOf(uint8 plot) public pure returns (uint64) {
        uint16[16] memory r = [uint16(0), 40, 80, 50, 70, 40, 90, 60, 50, 70, 40, 60, 50, 30, 50, 80];
        return r[plot];
    }

    // ---------------------------------------------------------------------
    // Lobby
    // ---------------------------------------------------------------------

    function createGame() external returns (uint256 gameId) {
        gameId = ++gameCount;
        Game storage g = _games[gameId];
        g.status = Status.Lobby;
        g.creator = msg.sender;
        g.players[0] = msg.sender;
        g.seatsTaken = 1;
        emit GameCreated(gameId, msg.sender);
        emit PlayerJoined(gameId, 0, msg.sender, false);
    }

    function join(uint256 gameId) external {
        Game storage g = _game(gameId);
        if (g.seatsTaken >= SEATS) revert GameFull();
        if (g.status != Status.Lobby) revert BadStatus();
        for (uint8 s = 0; s < g.seatsTaken; s++) {
            if (g.players[s] == msg.sender) revert AlreadyJoined();
        }
        uint8 seat = g.seatsTaken++;
        g.players[seat] = msg.sender;
        emit PlayerJoined(gameId, seat, msg.sender, false);
        if (g.seatsTaken == SEATS) _start(gameId, g);
    }

    /// @notice Creator only: remaining seats become bots and the game starts.
    function fillWithBots(uint256 gameId) external {
        Game storage g = _game(gameId);
        if (g.status != Status.Lobby) revert BadStatus();
        if (msg.sender != g.creator) revert NotCreator();
        for (uint8 s = g.seatsTaken; s < SEATS; s++) {
            g.players[s] = botOperator;
            g.isBot[s] = true;
            emit PlayerJoined(gameId, s, botOperator, true);
        }
        g.seatsTaken = SEATS;
        _start(gameId, g);
    }

    function _start(uint256 gameId, Game storage g) private {
        g.status = Status.Playing;
        euint8 noOwner = FHE.asEuint8(0);
        euint64 zero64 = FHE.asEuint64(0);
        FHE.allowThis(noOwner);
        FHE.allowThis(zero64);
        for (uint8 i = 0; i < PLOTS; i++) {
            g.owner[i] = noOwner;
            g.vault[i] = zero64;
        }
        euint64 startCash = FHE.asEuint64(START_CASH);
        euint16 noDeeds = FHE.asEuint16(0);
        ebool no = FHE.asEbool(false);
        FHE.allowThis(startCash);
        FHE.allowThis(noDeeds);
        FHE.allowThis(no);
        for (uint8 s = 0; s < SEATS; s++) {
            g.balance[s] = startCash;
            g.deeds[s] = noDeeds;
            g.lastRent[s] = zero64;
            g.lastIncome[s] = zero64;
            g.lastBuyOk[s] = no;
            if (!g.isBot[s]) {
                FHE.allow(startCash, g.players[s]);
                FHE.allow(noDeeds, g.players[s]);
                FHE.allow(zero64, g.players[s]);
                FHE.allow(no, g.players[s]);
            }
        }
        g.turnDeadline = uint64(block.timestamp) + TURN_TIME;
        emit GameStarted(gameId);
    }

    // ---------------------------------------------------------------------
    // Turns
    // ---------------------------------------------------------------------

    /// @notice Take your turn. `buyOffset` is encrypted: 0 = no buy, 1..6 = buy the plot that many steps ahead.
    function takeTurn(uint256 gameId, uint8 steps, externalEuint8 buyOffset, bytes calldata proof) external {
        Game storage g = _game(gameId);
        uint8 seat = _currentSeat(g);
        if (g.isBot[seat] || msg.sender != g.players[seat]) revert NotYourTurn();
        euint8 offset = FHE.fromExternal(buyOffset, proof);
        _turn(gameId, g, seat, steps, offset);
    }

    /// @notice Bot operator only. Steps come from public pseudo-randomness (steps are public anyway);
    ///         the buy offset comes from the FHE random generator, so nobody (operator included) chooses or sees it.
    ///         Offsets are drawn from [0, 8): 0 and 7 mean no buy.
    function botTurn(uint256 gameId) external {
        Game storage g = _game(gameId);
        uint8 seat = _currentSeat(g);
        if (!g.isBot[seat]) revert NotYourTurn();
        if (msg.sender != botOperator) revert NotOperator();
        uint8 steps = 1 + uint8(uint256(keccak256(abi.encode(block.prevrandao, block.timestamp, gameId, g.turn))) % 3);
        _turn(gameId, g, seat, steps, FHE.randEuint8(8));
    }

    /// @notice Anyone, once the deadline has passed: the idle seat walks 1 step and buys nothing.
    function skipTurn(uint256 gameId) external {
        Game storage g = _game(gameId);
        uint8 seat = _currentSeat(g);
        if (block.timestamp <= g.turnDeadline) revert TooEarly();
        emit TurnSkipped(gameId, seat);
        _turn(gameId, g, seat, 1, FHE.asEuint8(0));
    }

    /// @dev Shared turn logic. Every call writes the same slots whatever the hidden outcome.
    function _turn(uint256 gameId, Game storage g, uint8 me, uint8 steps, euint8 offset) internal {
        if (steps < 1 || steps > 3) revert BadSteps();
        uint8 meTag = me + 1;
        uint8 from = g.pos[me];

        // Your rent receipt from others is "since your last turn": reset it now.
        euint64 zero64 = FHE.asEuint64(0);
        g.lastIncome[me] = zero64;

        // 1. Secret buy over the BUY_RANGE plots ahead. Skipping Town Square depends only on public position.
        euint64 bal = g.balance[me];
        euint16 deeds = g.deeds[me];
        euint64 cost = zero64;
        for (uint8 k = 1; k <= BUY_RANGE; k++) {
            uint8 i = (from + k) % PLOTS;
            if (i == 0) continue;
            ebool doBuy = FHE.and(
                FHE.and(FHE.eq(offset, k), FHE.eq(g.owner[i], uint8(0))),
                FHE.ge(bal, priceOf(i))
            );
            g.owner[i] = FHE.select(doBuy, FHE.asEuint8(meTag), g.owner[i]);
            FHE.allowThis(g.owner[i]);
            deeds = FHE.select(doBuy, FHE.or(deeds, uint16(1) << i), deeds);
            cost = FHE.add(cost, FHE.select(doBuy, FHE.asEuint64(priceOf(i)), zero64));
        }
        // Only one candidate can match the offset, and it required bal >= price, so this cannot wrap.
        bal = FHE.sub(bal, cost);
        ebool buyOk = FHE.ne(cost, uint64(0));

        // 2. Public move and salary.
        uint8 to = (from + steps) % PLOTS;
        if (from + steps >= PLOTS) bal = FHE.add(bal, SALARY);
        g.pos[me] = to;
        g.traffic[to] += 1;

        // 3. Rent on the (public) landing plot.
        euint64 due = zero64;
        if (to != 0) {
            euint8 o = g.owner[to];
            ebool owed = FHE.and(FHE.ne(o, uint8(0)), FHE.ne(o, meTag));
            due = FHE.select(owed, FHE.min(bal, rentOf(to)), zero64);
            bal = FHE.sub(bal, due);
            g.vault[to] = FHE.add(g.vault[to], due);
            FHE.allowThis(g.vault[to]);
            for (uint8 s = 0; s < SEATS; s++) {
                if (s == me) continue;
                euint64 credit = FHE.select(FHE.eq(o, s + 1), due, zero64);
                g.balance[s] = FHE.add(g.balance[s], credit);
                g.lastIncome[s] = FHE.add(g.lastIncome[s], credit);
                _grant64(g, s, g.balance[s]);
                _grant64(g, s, g.lastIncome[s]);
            }
        } else {
            // Same shape on Town Square: other seats still get fresh handles.
            for (uint8 s = 0; s < SEATS; s++) {
                if (s == me) continue;
                g.balance[s] = FHE.add(g.balance[s], zero64);
                g.lastIncome[s] = FHE.add(g.lastIncome[s], zero64);
                _grant64(g, s, g.balance[s]);
                _grant64(g, s, g.lastIncome[s]);
            }
        }

        // 4. Store and grant.
        g.balance[me] = bal;
        g.deeds[me] = deeds;
        g.lastRent[me] = due;
        g.lastBuyOk[me] = buyOk;
        _grant64(g, me, bal);
        _grant64(g, me, due);
        _grant64(g, me, zero64);
        FHE.allowThis(deeds);
        FHE.allowThis(buyOk);
        if (!g.isBot[me]) {
            FHE.allow(deeds, g.players[me]);
            FHE.allow(buyOk, g.players[me]);
        }

        // 5. Advance.
        g.raidUsed = false;
        g.turn += 1;
        if (g.turn >= TOTAL_TURNS) {
            g.status = Status.Scoring;
            emit GameOver(gameId);
        } else {
            g.turnDeadline = uint64(block.timestamp) + TURN_TIME;
        }
        emit TurnTaken(gameId, me, steps, to, g.turn);
    }

    function _grant64(Game storage g, uint8 seat, euint64 v) private {
        FHE.allowThis(v);
        if (!g.isBot[seat]) FHE.allow(v, g.players[seat]);
    }

    function _grant16(Game storage g, uint8 seat, euint16 v) private {
        FHE.allowThis(v);
        if (!g.isBot[seat]) FHE.allow(v, g.players[seat]);
    }

    // ---------------------------------------------------------------------
    // Raid
    // ---------------------------------------------------------------------

    /// @notice Accuse `accused` of owning `plot`. Before moving, at most once per turn, costs RAID_FEE.
    ///         Resolves in one transaction; only the yes/no result is made public.
    function raid(uint256 gameId, uint8 plot, uint8 accused) external {
        Game storage g = _game(gameId);
        uint8 me = _currentSeat(g);
        if (g.isBot[me] ? msg.sender != botOperator : msg.sender != g.players[me]) revert NotYourTurn();
        if (g.raidUsed) revert RaidUsed();
        if (plot == 0 || plot >= PLOTS || accused >= SEATS || accused == me) revert BadRaid();
        g.raidUsed = true;

        ebool hit = FHE.eq(g.owner[plot], accused + 1);
        euint64 zero64 = FHE.asEuint64(0);

        euint64 balMe = g.balance[me];
        balMe = FHE.sub(balMe, FHE.min(balMe, RAID_FEE));
        euint64 balAcc = g.balance[accused];

        // loot <= balAcc and fine <= balMe, so neither subtraction can wrap.
        euint64 loot = FHE.select(hit, FHE.min(g.vault[plot], balAcc), zero64);
        euint64 fine = FHE.select(hit, zero64, FHE.min(balMe, SLANDER_FINE));
        g.balance[accused] = FHE.add(FHE.sub(balAcc, loot), fine);
        g.balance[me] = FHE.sub(FHE.add(balMe, loot), fine);

        uint16 bit = uint16(1) << plot;
        g.owner[plot] = FHE.select(hit, FHE.asEuint8(me + 1), g.owner[plot]);
        g.vault[plot] = FHE.select(hit, zero64, g.vault[plot]);
        g.deeds[me] = FHE.select(hit, FHE.or(g.deeds[me], bit), g.deeds[me]);
        g.deeds[accused] = FHE.select(hit, FHE.and(g.deeds[accused], ~bit), g.deeds[accused]);

        FHE.allowThis(g.owner[plot]);
        FHE.allowThis(g.vault[plot]);
        _grant64(g, me, g.balance[me]);
        _grant64(g, accused, g.balance[accused]);
        _grant16(g, me, g.deeds[me]);
        _grant16(g, accused, g.deeds[accused]);

        FHE.allowThis(hit);
        FHE.makePubliclyDecryptable(hit);
        g.lastRaidHit = hit;
        emit Raid(gameId, me, plot, accused, FHE.toBytes32(hit));
    }

    // ---------------------------------------------------------------------
    // Ending: score, reveal, finalize
    // ---------------------------------------------------------------------

    /// @notice After round 6, once per seat (split per seat to stay inside the HCU limit).
    ///         score = balance + sum over owned plots of (price + rent the plot earned).
    function computeScore(uint256 gameId, uint8 seat) external {
        Game storage g = _game(gameId);
        if (g.status != Status.Scoring) revert BadStatus();
        if (seat >= SEATS) revert BadRaid();
        uint8 flag = uint8(1) << seat;
        if (g.scored & flag != 0) revert AlreadyScored();
        g.scored |= flag;

        euint64 zero64 = FHE.asEuint64(0);
        // Pairwise (tree) sum keeps the dependency depth at log2(16) additions instead of 15.
        euint64[16] memory terms;
        terms[0] = g.balance[seat];
        for (uint8 p = 1; p < PLOTS; p++) {
            terms[p] = FHE.select(FHE.eq(g.owner[p], seat + 1), FHE.add(g.vault[p], priceOf(p)), zero64);
        }
        for (uint8 width = 1; width < PLOTS; width *= 2) {
            for (uint8 i = 0; i + width < PLOTS; i += 2 * width) {
                terms[i] = FHE.add(terms[i], terms[i + width]);
            }
        }
        g.score[seat] = terms[0];
        FHE.allowThis(terms[0]);
        emit ScoreComputed(gameId, seat);
    }

    /// @notice Marks the 4 scores and 16 owners publicly decryptable and emits their handles in the order finalize expects.
    function reveal(uint256 gameId) external {
        Game storage g = _game(gameId);
        if (g.status != Status.Scoring || g.scored != 0x0f) revert NotReady();
        if (g.revealed) revert AlreadyFinalized();
        g.revealed = true;
        bytes32[] memory handles = _revealHandles(g);
        for (uint8 s = 0; s < SEATS; s++) FHE.makePubliclyDecryptable(g.score[s]);
        for (uint8 p = 0; p < PLOTS; p++) FHE.makePubliclyDecryptable(g.owner[p]);
        emit Revealed(gameId, handles);
    }

    /// @notice Anyone: submit the public decryption of the revealed handles with the KMS proof.
    ///         The contract rebuilds the handle list in the same order and checks the signatures.
    function finalize(uint256 gameId, bytes calldata abiEncodedClearValues, bytes calldata decryptionProof) external {
        Game storage g = _game(gameId);
        if (!g.revealed) revert NotReady();
        if (g.finalized) revert AlreadyFinalized();
        FHE.checkSignatures(_revealHandles(g), abiEncodedClearValues, decryptionProof);
        g.finalized = true;
        g.status = Status.Finished;

        // 20 static values ABI-encode exactly like a uint256[20].
        uint256[20] memory v = abi.decode(abiEncodedClearValues, (uint256[20]));
        uint8 best = 0;
        for (uint8 s = 0; s < SEATS; s++) {
            g.finalScore[s] = uint64(v[s]);
            if (v[s] > v[best]) best = s; // ties go to the lower seat
        }
        for (uint8 p = 0; p < PLOTS; p++) g.finalOwner[p] = uint8(v[SEATS + p]);
        g.winner = best;
        emit Finalized(gameId, best, g.finalScore, g.finalOwner);
    }

    /// @dev Fixed order: score[0..3], then owner[0..15].
    function _revealHandles(Game storage g) private view returns (bytes32[] memory h) {
        h = new bytes32[](SEATS + PLOTS);
        for (uint8 s = 0; s < SEATS; s++) h[s] = FHE.toBytes32(g.score[s]);
        for (uint8 p = 0; p < PLOTS; p++) h[SEATS + p] = FHE.toBytes32(g.owner[p]);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function _game(uint256 gameId) private view returns (Game storage g) {
        g = _games[gameId];
        if (g.status == Status.None) revert BadGame();
    }

    function _currentSeat(Game storage g) private view returns (uint8) {
        if (g.status != Status.Playing) revert BadStatus();
        return g.turn % SEATS;
    }

    function getGame(
        uint256 gameId
    )
        external
        view
        returns (
            Status status,
            address creator,
            address[4] memory players,
            bool[4] memory isBot,
            uint8 seatsTaken,
            uint8[4] memory pos,
            uint8 turn,
            uint64 turnDeadline,
            bool raidUsed
        )
    {
        Game storage g = _games[gameId];
        return (g.status, g.creator, g.players, g.isBot, g.seatsTaken, g.pos, g.turn, g.turnDeadline, g.raidUsed);
    }

    function getEnd(
        uint256 gameId
    )
        external
        view
        returns (
            uint8 scored,
            bool revealed,
            bool finalized,
            uint8 winner,
            uint64[4] memory finalScore,
            uint8[16] memory finalOwner
        )
    {
        Game storage g = _games[gameId];
        return (g.scored, g.revealed, g.finalized, g.winner, g.finalScore, g.finalOwner);
    }

    function getRevealHandles(uint256 gameId) external view returns (bytes32[] memory) {
        return _revealHandles(_games[gameId]);
    }

    function getLastRaidHit(uint256 gameId) external view returns (ebool) {
        return _games[gameId].lastRaidHit;
    }

    function getTraffic(uint256 gameId) external view returns (uint16[16] memory) {
        return _games[gameId].traffic;
    }

    /// @notice Encrypted handles for one seat. Only that seat's player can decrypt them.
    function getSeatHandles(
        uint256 gameId,
        uint8 seat
    )
        external
        view
        returns (euint64 balance, euint16 deeds, euint64 lastRent, euint64 lastIncome, ebool lastBuyOk)
    {
        Game storage g = _games[gameId];
        return (g.balance[seat], g.deeds[seat], g.lastRent[seat], g.lastIncome[seat], g.lastBuyOk[seat]);
    }

    /// @notice Encrypted owner and vault handles for a plot. Nobody can decrypt them until the end reveal.
    function getPlotHandles(uint256 gameId, uint8 plot) external view returns (euint8 owner, euint64 vault) {
        Game storage g = _games[gameId];
        return (g.owner[plot], g.vault[plot]);
    }
}
