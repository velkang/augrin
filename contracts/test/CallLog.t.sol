// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {CallLog} from "../src/CallLog.sol";
import {ICallLog} from "../src/interfaces/ICallLog.sol";
import {GapMath} from "../src/libraries/GapMath.sol";
import {TickMath} from "../src/libraries/TickMath.sol";
import {MockFeed} from "./mocks/MockFeed.sol";
import {MockPool} from "./mocks/MockPool.sol";
import {MockRegistry} from "./mocks/MockRegistry.sol";
import {MockToken} from "./mocks/MockToken.sol";

contract CallLogTest is Test {
    /// Fri 20 Nov 2026 23:42:40 UTC: the feed's last update before the weekend.
    uint256 internal constant FRIDAY = 1_795_218_160;
    /// Sun 22 Nov 2026 19:30 ET.
    uint256 internal constant SUNDAY = 1_795_393_800;
    /// Mon 23 Nov 2026 09:30 ET.
    uint40 internal constant MONDAY_OPEN = 1_795_444_200;
    int256 internal constant FRIDAY_PRICE = 13_400_000_000;
    int24 internal constant NVDA_TICK = -3100;
    bytes32 internal constant REASON = keccak256("reason");

    MockRegistry internal registry;
    MockToken internal usdc;
    MockToken internal nvda;
    MockToken internal aapl;
    MockPool internal nvdaPool;
    MockPool internal aaplPool;
    MockFeed internal nvdaFeed;
    MockFeed internal aaplFeed;
    CallLog internal callLog;

    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal adder = makeAddr("adder");

    function setUp() public {
        vm.warp(FRIDAY);
        registry = new MockRegistry();
        usdc = new MockToken(6);
        nvda = new MockToken(8);
        aapl = new MockToken(8);
        nvdaPool = new MockPool(address(usdc), address(nvda), NVDA_TICK);
        aaplPool = new MockPool(address(aapl), address(usdc), -NVDA_TICK);
        nvdaFeed = new MockFeed(8);
        aaplFeed = new MockFeed(8);
        nvdaFeed.push(FRIDAY_PRICE, FRIDAY);
        aaplFeed.push(FRIDAY_PRICE, FRIDAY);
        registry.set(address(nvda), 1e18, false);
        registry.set(address(aapl), 8e18, false);
        callLog = _deploy(
            _tickers("NVDA", "AAPL"),
            _addrs(address(nvda), address(aapl)),
            _addrs(address(nvdaPool), address(aaplPool)),
            _addrs(address(nvdaFeed), address(aaplFeed))
        );
        vm.warp(SUNDAY);
    }

    // ---------- constructor ----------

    function test_constructorStoresMarkets() public view {
        assertEq(callLog.marketCount(), 2);
        assertEq(callLog.marketId("NVDA"), 0);
        assertEq(callLog.marketId("AAPL"), 1);
        (string memory ticker, ICallLog.Market memory info) = callLog.market(0);
        assertEq(ticker, "NVDA");
        assertEq(info.token, address(nvda));
        assertEq(info.pool, address(nvdaPool));
        assertEq(info.feed, address(nvdaFeed));
        assertFalse(info.stockIsToken0);
        assertEq(info.stockDecimals, 8);
        assertEq(info.quoteDecimals, 6);
        assertEq(info.feedDecimals, 8);
        (, ICallLog.Market memory aaplInfo) = callLog.market(1);
        assertTrue(aaplInfo.stockIsToken0);
        assertEq(address(callLog.registry()), address(registry));
    }

    function test_constructorRejectsTooManyStockDecimals() public {
        ICallLog.MarketInput[] memory inputs = new ICallLog.MarketInput[](1);
        inputs[0] = ICallLog.MarketInput("NVDA", address(nvda), 19, address(nvdaPool), address(nvdaFeed));
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadMarket.selector, 0));
        new CallLog(registry, adder, inputs);
    }

    function test_constructorRejectsPoolWithoutToken() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadMarket.selector, 0));
        _deploy(_tickers("NVDA"), _addrs(address(nvda)), _addrs(address(aaplPool)), _addrs(address(nvdaFeed)));
    }

    function test_constructorRejectsDuplicateTicker() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadMarket.selector, 1));
        _deploy(
            _tickers("NVDA", "NVDA"),
            _addrs(address(nvda), address(aapl)),
            _addrs(address(nvdaPool), address(aaplPool)),
            _addrs(address(nvdaFeed), address(aaplFeed))
        );
    }

    function test_constructorRejectsEmptyTicker() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadMarket.selector, 0));
        _deploy(_tickers(""), _addrs(address(nvda)), _addrs(address(nvdaPool)), _addrs(address(nvdaFeed)));
    }

    function test_constructorAllowsNoMarkets() public {
        CallLog empty = _deploy(new string[](0), new address[](0), new address[](0), new address[](0));
        assertEq(empty.marketCount(), 0);
    }

    function test_constructorEmitsMarketAdded() public {
        vm.expectEmit();
        emit ICallLog.MarketAdded(0, "NVDA", address(nvda), address(nvdaPool), address(nvdaFeed));
        _deploy(_tickers("NVDA"), _addrs(address(nvda)), _addrs(address(nvdaPool)), _addrs(address(nvdaFeed)));
    }

    // ---------- adding markets ----------

    function test_adderAddsMarket() public {
        MockToken tsla = new MockToken(8);
        MockPool tslaPool = new MockPool(address(usdc), address(tsla), NVDA_TICK);
        MockFeed tslaFeed = new MockFeed(8);
        tslaFeed.push(FRIDAY_PRICE, FRIDAY);
        registry.set(address(tsla), 1e18, false);

        vm.expectEmit(address(callLog));
        emit ICallLog.MarketAdded(2, "TSLA", address(tsla), address(tslaPool), address(tslaFeed));
        vm.prank(adder);
        uint8 id = callLog.addMarket(
            ICallLog.MarketInput("TSLA", address(tsla), 8, address(tslaPool), address(tslaFeed))
        );

        assertEq(id, 2);
        assertEq(callLog.marketCount(), 3);
        assertEq(callLog.marketId("TSLA"), 2);
        assertEq(callLog.gap("TSLA"), callLog.gap("NVDA"));
        vm.prank(alice);
        uint256 callId = callLog.commitCall("TSLA", ICallLog.Direction.Up, REASON, MONDAY_OPEN);
        assertEq(callLog.getCall(callId).marketId, 2);
    }

    function test_addingAMarketLeavesExistingCallsAlone() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        (, ICallLog.Market memory before) = callLog.market(0);
        vm.prank(adder);
        callLog.addMarket(
            ICallLog.MarketInput("NVDA2", address(nvda), 8, address(nvdaPool), address(aaplFeed))
        );
        (, ICallLog.Market memory afterAdd) = callLog.market(0);
        assertEq(afterAdd.feed, before.feed);
        assertEq(afterAdd.pool, before.pool);
        assertEq(callLog.getCall(id).marketId, 0);
    }

    function test_onlyAdderAddsMarkets() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.NotAdder.selector, alice));
        vm.prank(alice);
        callLog.addMarket(
            ICallLog.MarketInput("TSLA", address(nvda), 8, address(nvdaPool), address(nvdaFeed))
        );
    }

    function test_addMarketRejectsTakenTicker() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadMarket.selector, 2));
        vm.prank(adder);
        callLog.addMarket(
            ICallLog.MarketInput("NVDA", address(nvda), 8, address(nvdaPool), address(aaplFeed))
        );
    }

    function test_renounceAdder() public {
        assertEq(callLog.adder(), adder);
        vm.expectEmit(address(callLog));
        emit ICallLog.AdderRenounced(adder);
        vm.prank(adder);
        callLog.renounceAdder();
        assertEq(callLog.adder(), address(0));
        vm.expectRevert(abi.encodeWithSelector(ICallLog.NotAdder.selector, adder));
        vm.prank(adder);
        callLog.addMarket(
            ICallLog.MarketInput("TSLA", address(nvda), 8, address(nvdaPool), address(nvdaFeed))
        );
    }

    function test_onlyAdderRenounces() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.NotAdder.selector, bob));
        vm.prank(bob);
        callLog.renounceAdder();
    }

    function test_deployWithoutAdderIsClosed() public {
        ICallLog.MarketInput[] memory inputs = new ICallLog.MarketInput[](1);
        inputs[0] = ICallLog.MarketInput("NVDA", address(nvda), 8, address(nvdaPool), address(nvdaFeed));
        CallLog closed = new CallLog(registry, address(0), inputs);
        assertEq(closed.adder(), address(0));
        vm.expectRevert(abi.encodeWithSelector(ICallLog.NotAdder.selector, address(this)));
        closed.addMarket(inputs[0]);
    }

    function test_marketLimit() public {
        vm.startPrank(adder);
        for (uint256 i = 2; i < 255; i++) {
            callLog.addMarket(
                ICallLog.MarketInput(vm.toString(i), address(nvda), 8, address(nvdaPool), address(nvdaFeed))
            );
        }
        assertEq(callLog.marketCount(), 255);
        vm.expectRevert(ICallLog.MarketLimit.selector);
        callLog.addMarket(ICallLog.MarketInput("X", address(nvda), 8, address(nvdaPool), address(nvdaFeed)));
        vm.stopPrank();
    }

    function test_constructorRejectsFeedWithTooManyDecimals() public {
        MockFeed wide = new MockFeed(19);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadMarket.selector, 0));
        _deploy(_tickers("NVDA"), _addrs(address(nvda)), _addrs(address(nvdaPool)), _addrs(address(wide)));
    }

    function test_constructorRejectsZeroRegistry() public {
        vm.expectRevert(ICallLog.ZeroRegistry.selector);
        new CallLog(MockRegistry(address(0)), adder, new ICallLog.MarketInput[](1));
    }

    function test_unknownTicker() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.UnknownTicker.selector, "XYZ"));
        callLog.marketId("XYZ");
    }

    function test_unknownMarketId() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.UnknownMarket.selector, uint8(2)));
        callLog.market(2);
    }

    // ---------- gap ----------

    function test_gapMatchesTwapOverFeed() public view {
        uint256 twap = GapMath.stockPriceE18(TickMath.sqrtPriceAtTick(NVDA_TICK), false, 8, 6);
        int256 expected = GapMath.gapE18(twap, uint256(FRIDAY_PRICE) * 1e10);
        assertEq(callLog.gap("NVDA"), expected);
        // Tick -3100 is about $136.34 against $134: +1.75%.
        assertApproxEqAbs(callLog.gap("NVDA"), 0.0175e18, 0.0002e18);
    }

    function test_gapStockAsToken0() public view {
        // Mirrored pool, same price.
        assertApproxEqRel(callLog.gap("AAPL"), callLog.gap("NVDA"), 1e12);
    }

    function test_gapInfo() public view {
        ICallLog.GapInfo memory info = callLog.gapInfo("AAPL");
        assertEq(info.feedPrice, uint256(FRIDAY_PRICE) * 1e10);
        assertEq(info.feedUpdatedAt, FRIDAY);
        assertEq(info.multiplier, 8e18);
        assertFalse(info.paused);
        assertEq(info.gap, callLog.gap("AAPL"));
        assertGt(info.twapPrice, 136e18);
        assertEq(info.feedRoundId, (uint80(1) << 64) | 1);
        assertEq(info.feedAnswer, FRIDAY_PRICE);
    }

    function test_gapRevertsWhilePaused() public {
        registry.set(address(nvda), 1e18, true);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.OraclePaused.selector, address(nvda)));
        callLog.gap("NVDA");
        ICallLog.GapInfo memory info = callLog.gapInfo("NVDA");
        assertTrue(info.paused);
    }

    function test_gapRevertsOnBadAnswer() public {
        nvdaFeed.push(0, SUNDAY);
        vm.expectRevert(abi.encodeWithSelector(GapMath.NonPositiveAnswer.selector, int256(0)));
        callLog.gap("NVDA");
    }

    function test_gapRevertsWhenPoolHistoryTooShort() public {
        nvdaPool.setTooOld(true);
        vm.expectRevert(bytes("OLD"));
        callLog.gap("NVDA");
    }

    // ---------- commit ----------

    function test_commitRecordsCall() public {
        int256 gapNow = callLog.gap("NVDA");
        vm.expectEmit(address(callLog));
        emit ICallLog.CallCommitted(
            0,
            alice,
            0,
            ICallLog.Direction.Up,
            (uint80(1) << 64) | 1,
            int128(FRIDAY_PRICE),
            int128(gapNow),
            uint40(FRIDAY),
            MONDAY_OPEN,
            REASON
        );
        vm.prank(alice);
        uint256 id = callLog.commitCall("NVDA", ICallLog.Direction.Up, REASON, MONDAY_OPEN);

        assertEq(id, 0);
        assertEq(callLog.callCount(), 1);
        ICallLog.Call memory c = callLog.getCall(id);
        assertEq(c.author, alice);
        assertEq(c.committedAt, SUNDAY);
        assertEq(c.resolveAfter, MONDAY_OPEN);
        assertEq(c.marketId, 0);
        assertEq(uint8(c.direction), uint8(ICallLog.Direction.Up));
        assertEq(c.refRoundId, (uint80(1) << 64) | 1);
        assertEq(c.refUpdatedAt, FRIDAY);
        assertEq(c.refPrice, FRIDAY_PRICE);
        assertEq(c.gapAtCommit, gapNow);
        assertEq(uint8(c.outcome), uint8(ICallLog.Outcome.Pending));
        assertEq(c.reasonHash, REASON);
        assertEq(c.multiplierAtCommit, 1e18);
    }

    function test_commitNeedsSixHoursLead() public {
        uint40 soon = uint40(SUNDAY + 6 hours - 1);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadResolveAfter.selector, soon));
        callLog.commitCall("NVDA", ICallLog.Direction.Up, REASON, soon);
        callLog.commitCall("NVDA", ICallLog.Direction.Up, REASON, soon + 1);
        assertEq(callLog.callCount(), 1);
    }

    function test_commitRevertsWhilePaused() public {
        registry.set(address(nvda), 1e18, true);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.OraclePaused.selector, address(nvda)));
        callLog.commitCall("NVDA", ICallLog.Direction.Up, REASON, MONDAY_OPEN);
    }

    function test_commitRevertsWhenFeedNotHeld() public {
        nvdaFeed.push(FRIDAY_PRICE, SUNDAY - 1 hours);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.FeedNotHeld.selector, SUNDAY - 1 hours, 12 hours));
        callLog.commitCall("NVDA", ICallLog.Direction.Up, REASON, MONDAY_OPEN);
    }

    function test_commitAllowsExactlyMinHeld() public {
        nvdaFeed.push(FRIDAY_PRICE, SUNDAY - 12 hours);
        callLog.commitCall("NVDA", ICallLog.Direction.Up, REASON, MONDAY_OPEN);
        assertEq(callLog.callCount(), 1);
    }

    function test_commitRevertsOnBadResolveAfter() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadResolveAfter.selector, uint40(SUNDAY)));
        callLog.commitCall("NVDA", ICallLog.Direction.Up, REASON, uint40(SUNDAY));
        uint40 tooLate = uint40(SUNDAY + 7 days + 1);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadResolveAfter.selector, tooLate));
        callLog.commitCall("NVDA", ICallLog.Direction.Up, REASON, tooLate);
    }

    function test_commitRevertsOnUnknownTicker() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.UnknownTicker.selector, "XYZ"));
        callLog.commitCall("XYZ", ICallLog.Direction.Up, REASON, MONDAY_OPEN);
    }

    function test_commitCalls() public {
        ICallLog.CallInput[] memory inputs = new ICallLog.CallInput[](2);
        inputs[0] = ICallLog.CallInput("NVDA", ICallLog.Direction.Up, REASON, MONDAY_OPEN);
        inputs[1] = ICallLog.CallInput("AAPL", ICallLog.Direction.Down, bytes32(0), MONDAY_OPEN);
        vm.prank(bob);
        uint256[] memory ids = callLog.commitCalls(inputs);
        assertEq(ids.length, 2);
        assertEq(ids[1], 1);
        assertEq(callLog.getCall(1).author, bob);
        assertEq(callLog.getCall(1).marketId, 1);
        assertEq(uint8(callLog.getCall(1).direction), uint8(ICallLog.Direction.Down));
    }

    function test_getCallRevertsOnUnknownId() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.UnknownCall.selector, 0));
        callLog.getCall(0);
    }

    // ---------- resolve ----------

    function test_resolveHitUp() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        uint80 round = _openWith(FRIDAY_PRICE + 1e8);
        vm.expectEmit(address(callLog));
        emit ICallLog.CallResolved(
            id, alice, 0, bob, round, int128(FRIDAY_PRICE + 1e8), MONDAY_OPEN + 5, ICallLog.Outcome.Hit
        );
        vm.prank(bob);
        assertEq(uint8(callLog.resolve(id, round)), uint8(ICallLog.Outcome.Hit));
        ICallLog.Call memory c = callLog.getCall(id);
        assertEq(c.resolvedRoundId, round);
        assertEq(c.resolvedPrice, FRIDAY_PRICE + 1e8);
        assertEq(c.resolvedUpdatedAt, MONDAY_OPEN + 5);
    }

    function test_resolveMissUp() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        uint80 round = _openWith(FRIDAY_PRICE - 1);
        assertEq(uint8(callLog.resolve(id, round)), uint8(ICallLog.Outcome.Miss));
    }

    function test_resolveHitDown() public {
        uint256 id = _commit(ICallLog.Direction.Down);
        uint80 round = _openWith(FRIDAY_PRICE - 1);
        assertEq(uint8(callLog.resolve(id, round)), uint8(ICallLog.Outcome.Hit));
    }

    function test_resolveMissDown() public {
        uint256 id = _commit(ICallLog.Direction.Down);
        uint80 round = _openWith(FRIDAY_PRICE + 1);
        assertEq(uint8(callLog.resolve(id, round)), uint8(ICallLog.Outcome.Miss));
    }

    function test_resolveFlat() public {
        uint256 id = _commit(ICallLog.Direction.Down);
        uint80 round = _openWith(FRIDAY_PRICE);
        assertEq(uint8(callLog.resolve(id, round)), uint8(ICallLog.Outcome.Flat));
    }

    function test_resolveIgnoresUpdatesBeforeResolveAfter() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        // The overnight session restarts at Sun 20:00 ET, before the open.
        uint80 overnight = nvdaFeed.push(FRIDAY_PRICE + 5e8, SUNDAY + 1 hours);
        uint80 open = nvdaFeed.push(FRIDAY_PRICE - 1, MONDAY_OPEN);
        vm.warp(MONDAY_OPEN + 60);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.NotFirstRoundAfter.selector, overnight));
        callLog.resolve(id, overnight);
        assertEq(uint8(callLog.resolve(id, open)), uint8(ICallLog.Outcome.Miss));
    }

    function test_resolveRejectsLaterRound() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        nvdaFeed.push(FRIDAY_PRICE - 1, MONDAY_OPEN);
        uint80 later = nvdaFeed.push(FRIDAY_PRICE + 1, MONDAY_OPEN + 60);
        vm.warp(MONDAY_OPEN + 120);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.NotFirstRoundAfter.selector, later));
        callLog.resolve(id, later);
    }

    function test_resolveRejectsFirstRoundOfPhase() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        nvdaFeed.newPhase();
        uint80 round = nvdaFeed.push(FRIDAY_PRICE + 1, MONDAY_OPEN);
        vm.warp(MONDAY_OPEN + 60);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.NotFirstRoundAfter.selector, round));
        callLog.resolve(id, round);
    }

    function test_resolveRejectsMissingRound() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        vm.warp(MONDAY_OPEN + 60);
        uint80 missing = (uint80(1) << 64) | 9;
        vm.expectRevert(abi.encodeWithSelector(ICallLog.NotFirstRoundAfter.selector, missing));
        callLog.resolve(id, missing);
    }

    function test_resolveAcceptsRoundExactlyAtResolveAfter() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        uint80 round = nvdaFeed.push(FRIDAY_PRICE + 1, MONDAY_OPEN);
        vm.warp(MONDAY_OPEN + 60);
        assertEq(uint8(callLog.resolve(id, round)), uint8(ICallLog.Outcome.Hit));
    }

    function test_resolveRejectsRoundFromOlderPhase() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        // Phase 1 keeps transmitting after phase 2 starts (seen on the NVDA proxy: ~9 days of overlap).
        nvdaFeed.push(FRIDAY_PRICE, MONDAY_OPEN - 60);
        uint80 oldPhase = nvdaFeed.push(FRIDAY_PRICE + 1, MONDAY_OPEN + 5);
        nvdaFeed.newPhase();
        nvdaFeed.push(FRIDAY_PRICE, MONDAY_OPEN - 30);
        uint80 current = nvdaFeed.push(FRIDAY_PRICE - 1, MONDAY_OPEN + 10);
        vm.warp(MONDAY_OPEN + 60);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.WrongPhase.selector, oldPhase));
        callLog.resolve(id, oldPhase);
        assertEq(uint8(callLog.resolve(id, current)), uint8(ICallLog.Outcome.Miss));
    }

    function test_resolveVoidsWhenMultiplierChanged() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        uint80 round = _openWith(FRIDAY_PRICE * 2);
        registry.set(address(nvda), 2e18, false);
        assertEq(uint8(callLog.resolve(id, round)), uint8(ICallLog.Outcome.Void));
        assertEq(uint8(callLog.getCall(id).outcome), uint8(ICallLog.Outcome.Void));
    }

    function test_voidAfterExpiry() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        uint256 expiry = uint256(MONDAY_OPEN) + 14 days;
        vm.warp(expiry - 1);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.TooEarlyToVoid.selector, id));
        callLog.voidCall(id);
        vm.warp(expiry);
        vm.expectEmit(address(callLog));
        emit ICallLog.CallResolved(id, alice, 0, bob, 0, 0, 0, ICallLog.Outcome.Void);
        vm.prank(bob);
        callLog.voidCall(id);
        assertEq(uint8(callLog.getCall(id).outcome), uint8(ICallLog.Outcome.Void));
        vm.expectRevert(abi.encodeWithSelector(ICallLog.AlreadyResolved.selector, id));
        callLog.voidCall(id);
    }

    function test_voidUnknownCall() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.UnknownCall.selector, 5));
        callLog.voidCall(5);
    }

    function test_resolvedCallCannotBeVoided() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        _resolveAtOpen(id);
        vm.warp(uint256(MONDAY_OPEN) + 15 days);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.AlreadyResolved.selector, id));
        callLog.voidCall(id);
    }

    function test_resolveRevertsWhilePaused() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        uint80 round = _openWith(FRIDAY_PRICE + 1);
        registry.set(address(nvda), 1e18, true);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.OraclePaused.selector, address(nvda)));
        callLog.resolve(id, round);
    }

    function test_resolveRevertsOnBadAnswer() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        uint80 round = _openWith(0);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.BadAnswer.selector, int256(0)));
        callLog.resolve(id, round);
    }

    function test_resolveTwiceReverts() public {
        uint256 id = _commit(ICallLog.Direction.Up);
        uint80 round = _openWith(FRIDAY_PRICE + 1);
        callLog.resolve(id, round);
        vm.expectRevert(abi.encodeWithSelector(ICallLog.AlreadyResolved.selector, id));
        callLog.resolve(id, round);
    }

    function test_resolveUnknownCall() public {
        vm.expectRevert(abi.encodeWithSelector(ICallLog.UnknownCall.selector, 3));
        callLog.resolve(3, 1);
    }

    function test_resolveMany() public {
        uint256 up = _commit(ICallLog.Direction.Up);
        uint256 down = _commit(ICallLog.Direction.Down);
        uint80 round = _openWith(FRIDAY_PRICE + 1);
        uint256[] memory ids = new uint256[](2);
        ids[0] = up;
        ids[1] = down;
        uint80[] memory rounds = new uint80[](2);
        rounds[0] = round;
        rounds[1] = round;
        ICallLog.Outcome[] memory outcomes = callLog.resolveMany(ids, rounds);
        assertEq(uint8(outcomes[0]), uint8(ICallLog.Outcome.Hit));
        assertEq(uint8(outcomes[1]), uint8(ICallLog.Outcome.Miss));
    }

    function test_resolveManyLengthMismatch() public {
        vm.expectRevert(ICallLog.LengthMismatch.selector);
        callLog.resolveMany(new uint256[](1), new uint80[](2));
    }

    function testFuzz_outcome(int64 delta, bool up) public {
        int256 price = FRIDAY_PRICE + int256(bound(delta, -1e10, 1e10));
        ICallLog.Direction direction = up ? ICallLog.Direction.Up : ICallLog.Direction.Down;
        uint256 id = _commit(direction);
        uint80 round = _openWith(price);
        ICallLog.Outcome outcome = callLog.resolve(id, round);
        if (price == FRIDAY_PRICE) {
            assertEq(uint8(outcome), uint8(ICallLog.Outcome.Flat));
        } else if ((price > FRIDAY_PRICE) == up) {
            assertEq(uint8(outcome), uint8(ICallLog.Outcome.Hit));
        } else {
            assertEq(uint8(outcome), uint8(ICallLog.Outcome.Miss));
        }
    }

    function test_constants() public view {
        assertEq(callLog.TWAP_WINDOW(), 1800);
        assertEq(callLog.MIN_HELD_SECONDS(), 12 hours);
        assertEq(callLog.MAX_RESOLVE_DELAY(), 7 days);
        assertEq(callLog.MIN_LEAD_SECONDS(), 6 hours);
        assertEq(callLog.VOID_AFTER(), 14 days);
    }

    // ---------- helpers ----------

    function _resolveAtOpen(uint256 id) internal {
        callLog.resolve(id, _openWith(FRIDAY_PRICE + 1));
    }

    function _commit(ICallLog.Direction direction) internal returns (uint256) {
        vm.prank(alice);
        return callLog.commitCall("NVDA", direction, REASON, MONDAY_OPEN);
    }

    /// Pushes the first update after the open (5 s late) and moves time past it.
    function _openWith(int256 price) internal returns (uint80 round) {
        round = nvdaFeed.push(price, MONDAY_OPEN + 5);
        vm.warp(MONDAY_OPEN + 60);
    }

    function _deploy(
        string[] memory tickers,
        address[] memory tokens,
        address[] memory pools,
        address[] memory feeds
    ) internal returns (CallLog) {
        ICallLog.MarketInput[] memory inputs = new ICallLog.MarketInput[](tickers.length);
        for (uint256 i = 0; i < tickers.length; i++) {
            inputs[i] = ICallLog.MarketInput(tickers[i], tokens[i], 8, pools[i], feeds[i]);
        }
        return new CallLog(registry, adder, inputs);
    }

    function _tickers(string memory a) internal pure returns (string[] memory out) {
        out = new string[](1);
        out[0] = a;
    }

    function _tickers(string memory a, string memory b) internal pure returns (string[] memory out) {
        out = new string[](2);
        out[0] = a;
        out[1] = b;
    }

    function _addrs(address a) internal pure returns (address[] memory out) {
        out = new address[](1);
        out[0] = a;
    }

    function _addrs(address a, address b) internal pure returns (address[] memory out) {
        out = new address[](2);
        out[0] = a;
        out[1] = b;
    }
}
