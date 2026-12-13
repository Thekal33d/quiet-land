// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {SecretEmpires} from "../SecretEmpires.sol";

/// @dev Test-only: lets tests force a low balance. Never deployed outside tests.
contract SecretEmpiresHarness is SecretEmpires {
    constructor(address operator) SecretEmpires(operator) {}

    function setBalance(uint256 gameId, uint8 seat, uint64 amount) external {
        Game storage g = _games[gameId];
        euint64 v = FHE.asEuint64(amount);
        FHE.allowThis(v);
        if (!g.isBot[seat]) FHE.allow(v, g.players[seat]);
        g.balance[seat] = v;
    }
}
