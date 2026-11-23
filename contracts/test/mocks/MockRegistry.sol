// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IOnchainRegistry} from "../../src/interfaces/IOnchainRegistry.sol";

contract MockRegistry is IOnchainRegistry {
    struct Params {
        uint256 multiplier;
        bool paused;
        bool known;
    }

    mapping(address => Params) internal params;

    function set(address token, uint256 multiplier, bool paused) external {
        params[token] = Params(multiplier, paused, true);
    }

    function getOracleParams(address token) external view override returns (uint256, bool) {
        Params memory p = params[token];
        require(p.known, "unknown token");
        return (p.multiplier, p.paused);
    }
}
