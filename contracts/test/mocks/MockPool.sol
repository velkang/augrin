// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ISlipstreamPool} from "../../src/interfaces/ISlipstreamPool.sol";

/// @dev observe() returns cumulatives for a constant average tick over any window.
contract MockPool is ISlipstreamPool {
    address public immutable override token0;
    address public immutable override token1;
    int24 public avgTick;
    bool public tooOld;

    constructor(address token0_, address token1_, int24 avgTick_) {
        token0 = token0_;
        token1 = token1_;
        avgTick = avgTick_;
    }

    function setAvgTick(int24 tick) external {
        avgTick = tick;
    }

    function setTooOld(bool value) external {
        tooOld = value;
    }

    function observe(uint32[] calldata secondsAgos)
        external
        view
        override
        returns (int56[] memory cumulatives, uint160[] memory perLiquidity)
    {
        require(!tooOld, "OLD");
        cumulatives = new int56[](secondsAgos.length);
        perLiquidity = new uint160[](secondsAgos.length);
        int56 nowCumulative = 1_000_000_000;
        for (uint256 i = 0; i < secondsAgos.length; i++) {
            cumulatives[i] = nowCumulative - int56(avgTick) * int56(uint56(secondsAgos[i]));
        }
    }
}
