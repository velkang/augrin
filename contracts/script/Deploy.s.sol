// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script} from "forge-std/Script.sol";
import {CallLog} from "../src/CallLog.sol";
import {IOnchainRegistry} from "../src/interfaces/IOnchainRegistry.sol";
import {BaseMarkets} from "./BaseMarkets.sol";

/// @notice Deploys CallLog with the 10 Base markets. The signer is chosen on the command line
/// (--account / --ledger); no key is read here.
contract Deploy is Script {
    function run() external returns (CallLog callLog) {
        require(block.chainid == 8453, "Base mainnet only");
        vm.startBroadcast();
        callLog = new CallLog(IOnchainRegistry(BaseMarkets.REGISTRY), BaseMarkets.all());
        vm.stopBroadcast();
    }
}
