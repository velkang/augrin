// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice The Aerodrome Slipstream (concentrated liquidity) pool functions CallLog reads.
interface ISlipstreamPool {
    function token0() external view returns (address);

    function token1() external view returns (address);

    function observe(uint32[] calldata secondsAgos)
        external
        view
        returns (int56[] memory tickCumulatives, uint160[] memory secondsPerLiquidityCumulativeX128s);
}
