// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Coinbase Onchain Registry on Base. The ABI is not published; read from the bytecode selectors.
interface IOnchainRegistry {
    /// @return multiplier The token's multiplier, 18 decimals (splits and dividends).
    /// @return paused True while a corporate action is in progress.
    function getOracleParams(address token) external view returns (uint256 multiplier, bool paused);
}
