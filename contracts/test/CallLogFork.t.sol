// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {LibString} from "solady/utils/LibString.sol";
import {CallLog} from "../src/CallLog.sol";
import {ICallLog} from "../src/interfaces/ICallLog.sol";
import {IAggregatorV3} from "../src/interfaces/IAggregatorV3.sol";
import {IOnchainRegistry} from "../src/interfaces/IOnchainRegistry.sol";
import {GapMath} from "../src/libraries/GapMath.sol";
import {TickMath} from "../src/libraries/TickMath.sol";
import {BaseMarkets} from "../script/BaseMarkets.sol";

interface ISlot0 {
    function slot0() external view returns (uint160, int24, uint16, uint16, uint16, bool);
}

/// @notice Runs against Base mainnet state at pinned blocks. Needs an archive RPC in BASE_RPC_URL
/// (mainnet.base.org works); skipped when it is unset.
contract CallLogForkTest is Test {
    /// Sun 22 Nov 2026 23:30 UTC (18:30 ET): feeds held since Friday evening.
    uint256 internal constant SUNDAY_BLOCK = 60_999_125;
    uint256 internal constant SUNDAY_TS = 1_795_390_200;
    /// Mon 23 Nov 03:00 UTC: inside the overnight session (feeds restart Sun 20:00 ET).
    uint256 internal constant OVERNIGHT_BLOCK = 61_062_125;
    /// Mon 23 Nov 10:00 UTC.
    uint256 internal constant MONDAY_BLOCK = 61_188_125;
    /// Mon 23 Nov 05:30 UTC: six hours after the commit, inside the overnight session.
    uint40 internal constant RESOLVE_AFTER = 1_795_411_800;

    string internal rpc;
    CallLog internal callLog;

    function setUp() public {
        rpc = vm.envOr("BASE_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        _fork(SUNDAY_BLOCK);
        assertEq(block.timestamp, SUNDAY_TS);
        callLog = _deploy();
    }

    function test_readsRealMarkets() public view {
        assertEq(callLog.marketCount(), BaseMarkets.COUNT);
        for (uint8 i = 0; i < BaseMarkets.COUNT; i++) {
            (, ICallLog.Market memory m) = callLog.market(i);
            assertFalse(m.stockIsToken0, "USDC is token0 in all 10 pools");
            assertEq(m.stockDecimals, 8);
            assertEq(m.quoteDecimals, 6);
            assertEq(m.feedDecimals, 8);
        }
    }

    /// TickMath against the pools' own state: sqrtPrice(tick) <= sqrtPriceX96 < sqrtPrice(tick + 1).
    function test_tickMathBracketsRealSlot0() public view {
        for (uint8 i = 0; i < BaseMarkets.COUNT; i++) {
            (, ICallLog.Market memory m) = callLog.market(i);
            (uint160 sqrtPrice, int24 tick,,,,) = ISlot0(m.pool).slot0();
            assertLe(TickMath.sqrtPriceAtTick(tick), sqrtPrice);
            assertGt(TickMath.sqrtPriceAtTick(tick + 1), sqrtPrice);
        }
    }

    function test_gapIsSaneForAllTickers() public view {
        for (uint8 i = 0; i < BaseMarkets.COUNT; i++) {
            (string memory ticker, ICallLog.Market memory m) = callLog.market(i);
            ICallLog.GapInfo memory info = callLog.gapInfo(ticker);
            assertFalse(info.paused);
            assertLt(_abs(info.gap), 0.2e18, ticker);
            // The 30-min TWAP stays within 3% of spot on a quiet Sunday.
            (uint160 sqrtPrice,,,,,) = ISlot0(m.pool).slot0();
            uint256 spot = GapMath.stockPriceE18(sqrtPrice, false, 8, 6);
            assertApproxEqRel(info.twapPrice, spot, 0.03e18, ticker);
            assertEq(callLog.gap(ticker), info.gap);
        }
        // SNDKc: multiplier 8 after the split, and the feed already includes it, so the gap is small.
        ICallLog.GapInfo memory sndk = callLog.gapInfo("SNDK");
        assertEq(sndk.multiplier, 8e18);
    }

    function test_commitAndResolveAcrossTheOvernightRestart() public {
        uint256[] memory ids = _commitAll();
        vm.makePersistent(address(callLog));
        _fork(MONDAY_BLOCK);

        address stranger = makeAddr("stranger");
        uint256 resolved;
        for (uint256 i = 0; i < ids.length; i++) {
            ICallLog.Call memory c = callLog.getCall(ids[i]);
            (, ICallLog.Market memory m) = callLog.market(c.marketId);
            uint80 round = _firstRoundAtOrAfter(IAggregatorV3(m.feed), RESOLVE_AFTER);
            if (round != 0) {
                _assertWrongRoundsRejected(ids[i], round, IAggregatorV3(m.feed));
                vm.prank(stranger);
                ICallLog.Outcome outcome = callLog.resolve(ids[i], round);
                _assertOutcome(callLog.getCall(ids[i]), outcome);
                resolved++;
            }
        }
        // Most feeds update between 05:30 and 10:00 UTC on a Monday.
        assertGe(resolved, 8, "resolved calls");
    }

    function test_commitRevertsDuringOvernightSession() public {
        _fork(OVERNIGHT_BLOCK);
        CallLog overnight = _deploy();
        (,,, uint256 updatedAt,) = IAggregatorV3(0x04689a41629776563E6822F76f2e57D148d28513).latestRoundData();
        vm.expectRevert(abi.encodeWithSelector(ICallLog.FeedNotHeld.selector, updatedAt, 12 hours));
        overnight.commitCall("NVDA", ICallLog.Direction.Up, bytes32(0), uint40(block.timestamp + 1 days));
    }

    function test_registryReadsAndPauseFlag() public view {
        ICallLog.MarketInput[] memory markets = BaseMarkets.all();
        for (uint256 i = 0; i < markets.length; i++) {
            (uint256 multiplier, bool paused) =
                IOnchainRegistry(BaseMarkets.REGISTRY).getOracleParams(markets[i].token);
            assertGt(multiplier, 0);
            assertFalse(paused);
        }
    }

    // ---------- helpers ----------

    /// Coinbase stock tokens (B20) are native to the Base node: local EVMs can't run them, and the registry
    /// calls them. So registry answers come from the node itself (eth_call at the same block).
    function _fork(uint256 blockNumber) internal {
        vm.createSelectFork(rpc, blockNumber);
        ICallLog.MarketInput[] memory markets = BaseMarkets.all();
        for (uint256 i = 0; i < markets.length; i++) {
            bytes memory data = abi.encodeCall(IOnchainRegistry.getOracleParams, (markets[i].token));
            string memory params = string.concat(
                '[{"to":"',
                vm.toString(BaseMarkets.REGISTRY),
                '","data":"',
                vm.toString(data),
                '"},"',
                LibString.toMinimalHexString(blockNumber),
                '"]'
            );
            vm.mockCall(BaseMarkets.REGISTRY, data, vm.rpc("eth_call", params));
        }
    }

    function _deploy() internal returns (CallLog) {
        return new CallLog(IOnchainRegistry(BaseMarkets.REGISTRY), address(this), BaseMarkets.all());
    }

    function _commitAll() internal returns (uint256[] memory) {
        ICallLog.CallInput[] memory inputs = new ICallLog.CallInput[](BaseMarkets.COUNT);
        for (uint8 i = 0; i < BaseMarkets.COUNT; i++) {
            (string memory ticker,) = callLog.market(i);
            int256 gapNow = callLog.gap(ticker);
            ICallLog.Direction direction = gapNow >= 0 ? ICallLog.Direction.Up : ICallLog.Direction.Down;
            inputs[i] = ICallLog.CallInput(ticker, direction, keccak256(bytes(ticker)), RESOLVE_AFTER);
        }
        return callLog.commitCalls(inputs);
    }

    /// Walks back from the latest round to the first one updated at or after `after_` (0 if none yet).
    function _firstRoundAtOrAfter(IAggregatorV3 feed, uint40 after_) internal view returns (uint80) {
        (uint80 round,,, uint256 updatedAt,) = feed.latestRoundData();
        if (updatedAt < after_) return 0;
        while (true) {
            (,,, uint256 previous,) = feed.getRoundData(round - 1);
            if (previous < after_) return round;
            round -= 1;
        }
        return 0;
    }

    function _assertWrongRoundsRejected(uint256 id, uint80 round, IAggregatorV3 feed) internal {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.NotFirstRoundAfter.selector, round - 1));
        callLog.resolve(id, round - 1);
        (uint80 latest,,,,) = feed.latestRoundData();
        if (latest > round) {
            vm.expectRevert(abi.encodeWithSelector(ICallLog.NotFirstRoundAfter.selector, round + 1));
            callLog.resolve(id, round + 1);
        }
    }

    function _assertOutcome(ICallLog.Call memory c, ICallLog.Outcome outcome) internal pure {
        assertEq(uint8(c.outcome), uint8(outcome));
        assertGe(c.resolvedUpdatedAt, RESOLVE_AFTER);
        if (c.resolvedPrice == c.refPrice) return assertEq(uint8(outcome), uint8(ICallLog.Outcome.Flat));
        bool hit = (c.resolvedPrice > c.refPrice) == (c.direction == ICallLog.Direction.Up);
        assertEq(uint8(outcome), uint8(hit ? ICallLog.Outcome.Hit : ICallLog.Outcome.Miss));
    }

    function _abs(int256 x) internal pure returns (uint256) {
        return uint256(x < 0 ? -x : x);
    }
}
