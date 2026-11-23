// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20Decimals} from "../../src/interfaces/IERC20Decimals.sol";

contract MockToken is IERC20Decimals {
    uint8 public immutable override decimals;

    constructor(uint8 decimals_) {
        decimals = decimals_;
    }
}
