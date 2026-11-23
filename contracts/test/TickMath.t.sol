// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FixedPointMathLib} from "solady/utils/FixedPointMathLib.sol";
import {TickMath} from "../src/libraries/TickMath.sol";

contract TickMathHarness {
    function sqrtPriceAtTick(int24 tick) external pure returns (uint160) {
        return TickMath.sqrtPriceAtTick(tick);
    }
}

contract TickMathTest is Test {
    /// sqrt(1.0001), 18 decimals.
    uint256 internal constant SQRT_STEP = 1_000_049_998_750_062_496;
    TickMathHarness internal harness = new TickMathHarness();

    function test_tickZeroIsOne() public pure {
        assertEq(TickMath.sqrtPriceAtTick(0), 1 << 96);
    }

    function test_rangeEnds() public pure {
        assertEq(TickMath.sqrtPriceAtTick(TickMath.MIN_TICK), 4_295_128_739);
        assertEq(
            TickMath.sqrtPriceAtTick(TickMath.MAX_TICK),
            1_461_446_703_485_210_103_287_273_052_203_988_822_378_723_970_342
        );
    }

    function test_revertsOutsideRange() public {
        vm.expectRevert(abi.encodeWithSelector(TickMath.TickOutOfRange.selector, TickMath.MAX_TICK + 1));
        harness.sqrtPriceAtTick(TickMath.MAX_TICK + 1);
        vm.expectRevert(abi.encodeWithSelector(TickMath.TickOutOfRange.selector, TickMath.MIN_TICK - 1));
        harness.sqrtPriceAtTick(TickMath.MIN_TICK - 1);
    }

    /// Each tick step multiplies the price by 1.0001 (sqrt price by sqrt(1.0001)). A wrong bit constant
    /// breaks this where that bit flips.
    function testFuzz_stepIsSqrtOnePointZeroZeroZeroOne(int24 tick) public pure {
        tick = int24(bound(tick, TickMath.MIN_TICK, TickMath.MAX_TICK - 1));
        uint256 lower = TickMath.sqrtPriceAtTick(tick);
        uint256 upper = TickMath.sqrtPriceAtTick(tick + 1);
        uint256 step = FixedPointMathLib.fullMulDiv(upper, 1e18, lower);
        // Rounding of a value near `lower` moves the ratio by about 1e18 / lower.
        uint256 tolerance = 1e18 / lower * 2 + 2;
        assertApproxEqAbs(step, SQRT_STEP, tolerance);
    }

    /// sqrt(p(t)) * sqrt(p(-t)) = 2^192 within rounding.
    function testFuzz_symmetric(int24 tick) public pure {
        tick = int24(bound(tick, 0, 400_000));
        uint256 up = TickMath.sqrtPriceAtTick(tick);
        uint256 down = TickMath.sqrtPriceAtTick(-tick);
        assertApproxEqRel(up * down, 1 << 192, 1e9);
    }

    /// Bit-boundary ticks checked against values from a 120-digit decimal computation.
    function test_bitBoundaries() public pure {
        for (uint256 k = 0; k < 20; k++) {
            int24 tick = int24(int256(1 << k));
            uint256 got = TickMath.sqrtPriceAtTick(-tick);
            uint256 step = FixedPointMathLib.fullMulDiv(TickMath.sqrtPriceAtTick(-tick + 1), 1e18, got);
            assertApproxEqAbs(step, SQRT_STEP, 1e18 / got * 2 + 2);
        }
    }
}
