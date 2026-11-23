// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FixedPointMathLib} from "solady/utils/FixedPointMathLib.sol";
import {SafeCastLib} from "solady/utils/SafeCastLib.sol";

/// @notice Pool price, feed price and the gap between them, all as 18-decimal numbers.
library GapMath {
    uint256 internal constant ONE = 1e18;

    error NonPositiveAnswer(int256 answer);
    error TooManyDecimals(uint8 decimals);

    /// @notice Price of one whole stock token in whole quote tokens, 18 decimals.
    /// @param sqrtPriceX96 sqrt(token1 / token0) in raw units, Q64.96.
    function stockPriceE18(uint160 sqrtPriceX96, bool stockIsToken0, uint8 stockDecimals, uint8 quoteDecimals)
        internal
        pure
        returns (uint256)
    {
        // Quote for 10^(stockDecimals + 18 - quoteDecimals) raw stock units = the price with 18 decimals.
        uint256 baseAmount = 10 ** (uint256(stockDecimals) + 18 - quoteDecimals);
        if (sqrtPriceX96 <= type(uint128).max) {
            uint256 ratioX192 = uint256(sqrtPriceX96) * sqrtPriceX96;
            return stockIsToken0
                ? FixedPointMathLib.fullMulDiv(ratioX192, baseAmount, 1 << 192)
                : FixedPointMathLib.fullMulDiv(1 << 192, baseAmount, ratioX192);
        }
        uint256 ratioX128 = FixedPointMathLib.fullMulDiv(sqrtPriceX96, sqrtPriceX96, 1 << 64);
        return stockIsToken0
            ? FixedPointMathLib.fullMulDiv(ratioX128, baseAmount, 1 << 128)
            : FixedPointMathLib.fullMulDiv(1 << 128, baseAmount, ratioX128);
    }

    function feedToE18(int256 answer, uint8 decimals) internal pure returns (uint256) {
        if (answer <= 0) revert NonPositiveAnswer(answer);
        if (decimals > 18) revert TooManyDecimals(decimals);
        return uint256(answer) * 10 ** (18 - uint256(decimals));
    }

    /// @notice price / reference - 1, 18 decimals.
    function gapE18(uint256 price, uint256 referencePrice) internal pure returns (int256) {
        return SafeCastLib.toInt256(FixedPointMathLib.fullMulDiv(price, ONE, referencePrice)) - int256(ONE);
    }

    /// @notice Time-weighted average tick, rounded toward negative infinity (as Uniswap's OracleLibrary).
    function averageTick(int56 startCumulative, int56 endCumulative, uint32 window)
        internal
        pure
        returns (int24)
    {
        int56 delta = endCumulative - startCumulative;
        int56 tick = delta / int56(uint56(window));
        if (delta < 0 && delta % int56(uint56(window)) != 0) tick--;
        return int24(tick);
    }
}
