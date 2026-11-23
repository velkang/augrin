// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {GapMath} from "../src/libraries/GapMath.sol";

contract GapMathHarness {
    function feedToE18(int256 answer, uint8 decimals) external pure returns (uint256) {
        return GapMath.feedToE18(answer, decimals);
    }

    function averageTick(int56 startCumulative, int56 endCumulative, uint32 window)
        external
        pure
        returns (int24)
    {
        return GapMath.averageTick(startCumulative, endCumulative, window);
    }
}

contract GapMathTest is Test {
    GapMathHarness internal harness = new GapMathHarness();

    /// NVDA pool slot0 on Base, 2026-11-23 (USDC token0, 6 dp; NVDAc token1, 8 dp).
    uint160 internal constant NVDA_SQRT = 67_896_616_121_204_752_508_324_876_764;
    /// 2^192 * 10^20 / NVDA_SQRT^2, computed exactly in Python.
    uint256 internal constant NVDA_PRICE_E18 = 136_164_190_085_173_902_646;

    function test_stockIsToken1() public pure {
        assertEq(GapMath.stockPriceE18(NVDA_SQRT, false, 8, 6), NVDA_PRICE_E18);
    }

    function test_stockIsToken0() public pure {
        // The same market with tokens swapped: the inverse sqrt price.
        uint160 inverse = uint160((uint256(1) << 192) / NVDA_SQRT);
        assertApproxEqRel(GapMath.stockPriceE18(inverse, true, 8, 6), NVDA_PRICE_E18, 1e6);
    }

    function test_largeSqrtPriceBranch() public pure {
        // sqrt price 2^140 (above 2^128): raw ratio token1/token0 = 2^88, exactly.
        uint160 sqrtPrice = uint160(1 << 140);
        assertEq(GapMath.stockPriceE18(sqrtPrice, true, 8, 6), (uint256(1) << 88) * 1e20);
        assertEq(GapMath.stockPriceE18(sqrtPrice, false, 8, 6), 0, "rounds down to zero");
    }

    function test_feedToE18() public view {
        assertEq(harness.feedToE18(13_604_814_633, 8), 136_048_146_330_000_000_000);
        assertEq(harness.feedToE18(5, 18), 5);
    }

    function test_feedToE18RejectsNonPositive() public {
        vm.expectRevert(abi.encodeWithSelector(GapMath.NonPositiveAnswer.selector, int256(0)));
        harness.feedToE18(0, 8);
        vm.expectRevert(abi.encodeWithSelector(GapMath.NonPositiveAnswer.selector, int256(-1)));
        harness.feedToE18(-1, 8);
    }

    function test_feedToE18RejectsTooManyDecimals() public {
        vm.expectRevert(abi.encodeWithSelector(GapMath.TooManyDecimals.selector, uint8(19)));
        harness.feedToE18(1, 19);
    }

    function test_gap() public pure {
        assertEq(GapMath.gapE18(101e18, 100e18), 0.01e18);
        assertEq(GapMath.gapE18(99e18, 100e18), -0.01e18);
        assertEq(GapMath.gapE18(100e18, 100e18), 0);
    }

    function test_averageTickRoundsTowardNegativeInfinity() public view {
        assertEq(harness.averageTick(0, 1800 * 5, 1800), 5);
        assertEq(harness.averageTick(0, -1800 * 5, 1800), -5);
        assertEq(harness.averageTick(0, -1800 * 5 - 1, 1800), -6);
        assertEq(harness.averageTick(0, 1800 * 5 + 1, 1800), 5);
        // NVDA pool, 2026-11-23: observe([1800, 0]).
        assertEq(harness.averageTick(-17_258_178_359, -17_263_757_160, 1800), -3100);
    }
}
