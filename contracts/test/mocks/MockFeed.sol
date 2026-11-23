// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IAggregatorV3} from "../../src/interfaces/IAggregatorV3.sol";

/// @dev Rounds are pushed with explicit timestamps. Round ids use Chainlink's phase << 64 | aggregatorRound.
contract MockFeed is IAggregatorV3 {
    struct Round {
        int256 answer;
        uint256 updatedAt;
    }

    uint8 public immutable override decimals;
    uint16 public phase = 1;
    uint64 public lastAggRound;
    mapping(uint80 => Round) internal rounds;

    constructor(uint8 decimals_) {
        decimals = decimals_;
    }

    function push(int256 answer, uint256 updatedAt) external returns (uint80 id) {
        lastAggRound += 1;
        id = (uint80(phase) << 64) | lastAggRound;
        rounds[id] = Round(answer, updatedAt);
    }

    function newPhase() external {
        phase += 1;
        lastAggRound = 0;
    }

    function latestRoundData() external view override returns (uint80, int256, uint256, uint256, uint80) {
        uint80 id = (uint80(phase) << 64) | lastAggRound;
        Round memory r = rounds[id];
        return (id, r.answer, r.updatedAt, r.updatedAt, id);
    }

    /// @dev Like the OCR2 aggregators on Base: a missing round returns zeros instead of reverting.
    function getRoundData(uint80 id)
        external
        view
        override
        returns (uint80, int256, uint256, uint256, uint80)
    {
        Round memory r = rounds[id];
        return (id, r.answer, r.updatedAt, r.updatedAt, id);
    }
}
