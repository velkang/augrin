// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SafeCastLib} from "solady/utils/SafeCastLib.sol";
import {ICallLog} from "./interfaces/ICallLog.sol";
import {IAggregatorV3} from "./interfaces/IAggregatorV3.sol";
import {IERC20Decimals} from "./interfaces/IERC20Decimals.sol";
import {IOnchainRegistry} from "./interfaces/IOnchainRegistry.sol";
import {ISlipstreamPool} from "./interfaces/ISlipstreamPool.sol";
import {GapMath} from "./libraries/GapMath.sol";
import {TickMath} from "./libraries/TickMath.sol";

/// @title Augrin CallLog
/// @notice Direction calls on Coinbase tokenized stocks, committed while the Chainlink feed is held (market
/// closed) and settled by anyone from the feed's first update at or after a stated time. Also exposes the
/// weekend gap (pool TWAP vs feed) to any contract. Holds no funds. Markets are append-only: once added, a
/// market's token, pool and feed can never change or be removed, so no call can be re-pointed after the fact.
/// One `adder` address may append new markets (every addition is an event) and can renounce that role.
contract CallLog is ICallLog {
    using SafeCastLib for uint256;
    using SafeCastLib for int256;

    uint32 public constant override TWAP_WINDOW = 30 minutes;
    /// @notice The feed must not have updated for this long at commit, so only off-hours calls get in.
    uint256 public constant override MIN_HELD_SECONDS = 12 hours;
    uint256 public constant override MAX_RESOLVE_DELAY = 7 days;
    /// @notice resolveAfter must be at least this far after the commit, so the author can't pick a moment
    /// whose first update is already predictable (e.g. right after the Sunday-evening restart).
    uint256 public constant override MIN_LEAD_SECONDS = 6 hours;
    uint256 public constant override VOID_AFTER = 14 days;

    IOnchainRegistry public immutable registry;
    /// @notice The only address that can append markets; address(0) once renounced.
    address public override adder;

    string[] internal _tickers;
    Market[] internal _markets;
    /// @dev keccak256(ticker) => market id + 1 (0 = unknown).
    mapping(bytes32 => uint256) internal _idPlusOne;
    Call[] internal _calls;

    constructor(IOnchainRegistry registry_, address adder_, MarketInput[] memory inputs) {
        if (address(registry_) == address(0)) revert ZeroRegistry();
        registry = registry_;
        adder = adder_;
        for (uint256 i = 0; i < inputs.length; i++) {
            _addMarket(inputs[i]);
        }
    }

    // ---------- markets ----------

    function addMarket(MarketInput calldata input) external override returns (uint8) {
        if (msg.sender != adder) revert NotAdder(msg.sender);
        return _addMarket(input);
    }

    function renounceAdder() external override {
        if (msg.sender != adder) revert NotAdder(msg.sender);
        adder = address(0);
        emit AdderRenounced(msg.sender);
    }

    function marketCount() external view override returns (uint256) {
        return _markets.length;
    }

    function marketId(string calldata ticker) public view override returns (uint8) {
        uint256 idPlusOne = _idPlusOne[keccak256(bytes(ticker))];
        if (idPlusOne == 0) revert UnknownTicker(ticker);
        return uint8(idPlusOne - 1);
    }

    function market(uint8 id) external view override returns (string memory ticker, Market memory info) {
        if (id >= _markets.length) revert UnknownMarket(id);
        return (_tickers[id], _markets[id]);
    }

    // ---------- gap ----------

    function gap(string calldata ticker) external view override returns (int256) {
        Market memory m = _markets[marketId(ticker)];
        GapInfo memory info = _gapInfo(m);
        if (info.paused) revert OraclePaused(m.token);
        return info.gap;
    }

    function gapInfo(string calldata ticker) external view override returns (GapInfo memory) {
        return _gapInfo(_markets[marketId(ticker)]);
    }

    // ---------- commit ----------

    function commitCall(string calldata ticker, Direction direction, bytes32 reasonHash, uint40 resolveAfter)
        external
        override
        returns (uint256)
    {
        return _commit(ticker, direction, reasonHash, resolveAfter);
    }

    function commitCalls(CallInput[] calldata inputs) external override returns (uint256[] memory callIds) {
        callIds = new uint256[](inputs.length);
        for (uint256 i = 0; i < inputs.length; i++) {
            CallInput calldata input = inputs[i];
            callIds[i] = _commit(input.ticker, input.direction, input.reasonHash, input.resolveAfter);
        }
    }

    // ---------- resolve ----------

    function resolve(uint256 callId, uint80 roundId) external override returns (Outcome) {
        return _resolve(callId, roundId);
    }

    function resolveMany(uint256[] calldata callIds, uint80[] calldata roundIds)
        external
        override
        returns (Outcome[] memory outcomes)
    {
        if (callIds.length != roundIds.length) revert LengthMismatch();
        outcomes = new Outcome[](callIds.length);
        for (uint256 i = 0; i < callIds.length; i++) {
            outcomes[i] = _resolve(callIds[i], roundIds[i]);
        }
    }

    // ---------- calls ----------

    function callCount() external view override returns (uint256) {
        return _calls.length;
    }

    function getCall(uint256 callId) external view override returns (Call memory) {
        if (callId >= _calls.length) revert UnknownCall(callId);
        return _calls[callId];
    }

    // ---------- internals ----------

    function _addMarket(MarketInput memory input) private returns (uint8 id) {
        uint256 index = _markets.length;
        if (index >= type(uint8).max) revert MarketLimit();
        bytes32 key = keccak256(bytes(input.ticker));
        if (bytes(input.ticker).length == 0 || _idPlusOne[key] != 0) revert BadMarket(index);
        address token0 = ISlipstreamPool(input.pool).token0();
        address token1 = ISlipstreamPool(input.pool).token1();
        if (input.token != token0 && input.token != token1) revert BadMarket(index);
        bool stockIsToken0 = input.token == token0;
        uint8 quoteDecimals = IERC20Decimals(stockIsToken0 ? token1 : token0).decimals();
        uint8 feedDecimals = IAggregatorV3(input.feed).decimals();
        if (input.stockDecimals > 18 || quoteDecimals > 18 || feedDecimals > 18) revert BadMarket(index);
        _idPlusOne[key] = index + 1;
        _tickers.push(input.ticker);
        _markets.push(
            Market(
                input.token,
                input.pool,
                input.feed,
                stockIsToken0,
                input.stockDecimals,
                quoteDecimals,
                feedDecimals
            )
        );
        id = uint8(index);
        emit MarketAdded(id, input.ticker, input.token, input.pool, input.feed);
    }

    function _gapInfo(Market memory m) private view returns (GapInfo memory info) {
        (uint80 roundId, int256 answer,, uint256 updatedAt,) = IAggregatorV3(m.feed).latestRoundData();
        (info.multiplier, info.paused) = registry.getOracleParams(m.token);
        info.feedRoundId = roundId;
        info.feedAnswer = answer;
        info.feedUpdatedAt = updatedAt;
        info.feedPrice = GapMath.feedToE18(answer, m.feedDecimals);
        info.twapPrice = _twapPrice(m);
        info.gap = GapMath.gapE18(info.twapPrice, info.feedPrice);
    }

    function _twapPrice(Market memory m) private view returns (uint256) {
        uint32[] memory secondsAgos = new uint32[](2);
        secondsAgos[0] = TWAP_WINDOW;
        (int56[] memory cumulatives,) = ISlipstreamPool(m.pool).observe(secondsAgos);
        int24 tick = GapMath.averageTick(cumulatives[0], cumulatives[1], TWAP_WINDOW);
        return GapMath.stockPriceE18(
            TickMath.sqrtPriceAtTick(tick), m.stockIsToken0, m.stockDecimals, m.quoteDecimals
        );
    }

    function _commit(string calldata ticker, Direction direction, bytes32 reasonHash, uint40 resolveAfter)
        private
        returns (uint256 callId)
    {
        uint8 id = marketId(ticker);
        GapInfo memory info = _gapInfo(_markets[id]);
        if (info.paused) revert OraclePaused(_markets[id].token);
        if (block.timestamp < info.feedUpdatedAt + MIN_HELD_SECONDS) {
            revert FeedNotHeld(info.feedUpdatedAt, MIN_HELD_SECONDS);
        }
        if (
            resolveAfter < block.timestamp + MIN_LEAD_SECONDS
                || resolveAfter > block.timestamp + MAX_RESOLVE_DELAY
        ) {
            revert BadResolveAfter(resolveAfter);
        }
        Call memory c = _newCall(id, direction, reasonHash, resolveAfter, info);
        callId = _calls.length;
        _calls.push(c);
        _emitCommitted(callId, c);
    }

    function _emitCommitted(uint256 callId, Call memory c) private {
        emit CallCommitted(
            callId,
            c.author,
            c.marketId,
            c.direction,
            c.refRoundId,
            c.refPrice,
            c.gapAtCommit,
            c.refUpdatedAt,
            c.resolveAfter,
            c.reasonHash
        );
    }

    function _newCall(
        uint8 id,
        Direction direction,
        bytes32 reasonHash,
        uint40 resolveAfter,
        GapInfo memory info
    ) private view returns (Call memory c) {
        c.author = msg.sender;
        c.committedAt = uint40(block.timestamp);
        c.resolveAfter = resolveAfter;
        c.marketId = id;
        c.direction = direction;
        c.refRoundId = info.feedRoundId;
        c.refUpdatedAt = uint40(info.feedUpdatedAt);
        c.refPrice = info.feedAnswer.toInt128();
        c.gapAtCommit = info.gap.toInt128();
        c.reasonHash = reasonHash;
        c.multiplierAtCommit = info.multiplier.toUint128();
    }

    function _resolve(uint256 callId, uint80 roundId) private returns (Outcome outcome) {
        if (callId >= _calls.length) revert UnknownCall(callId);
        Call storage c = _calls[callId];
        if (c.outcome != Outcome.Pending) revert AlreadyResolved(callId);
        Market memory m = _markets[c.marketId];
        (uint256 multiplier, bool paused) = registry.getOracleParams(m.token);
        if (paused) revert OraclePaused(m.token);
        (int256 answer, uint256 updatedAt) =
            _firstRoundAtOrAfter(IAggregatorV3(m.feed), roundId, c.resolveAfter);
        if (answer <= 0) revert BadAnswer(answer);
        int128 price = answer.toInt128();
        // A corporate action between commit and resolve changes what the feed measures: no fair outcome.
        outcome = multiplier == c.multiplierAtCommit ? _outcome(c.direction, price, c.refPrice) : Outcome.Void;
        c.outcome = outcome;
        c.resolvedRoundId = roundId;
        c.resolvedPrice = price;
        c.resolvedUpdatedAt = uint40(updatedAt);
        emit CallResolved(
            callId, c.author, c.marketId, msg.sender, roundId, price, uint40(updatedAt), outcome
        );
    }

    function voidCall(uint256 callId) external override {
        if (callId >= _calls.length) revert UnknownCall(callId);
        Call storage c = _calls[callId];
        if (c.outcome != Outcome.Pending) revert AlreadyResolved(callId);
        if (block.timestamp < uint256(c.resolveAfter) + VOID_AFTER) revert TooEarlyToVoid(callId);
        c.outcome = Outcome.Void;
        emit CallResolved(callId, c.author, c.marketId, msg.sender, 0, 0, 0, Outcome.Void);
    }

    /// @dev roundId must be in the proxy's current phase (old and new phases can overlap during a migration),
    /// updated at or after `after_`, with the round before it updated before `after_`. The first round of a
    /// phase can't be checked this way, so it is rejected (such a call can be voided after VOID_AFTER).
    function _firstRoundAtOrAfter(IAggregatorV3 feed, uint80 roundId, uint40 after_)
        private
        view
        returns (int256 answer, uint256 updatedAt)
    {
        (uint80 latestRoundId,,,,) = feed.latestRoundData();
        if (roundId >> 64 != latestRoundId >> 64) revert WrongPhase(roundId);
        (, answer,, updatedAt,) = feed.getRoundData(roundId);
        if (updatedAt < after_ || uint64(roundId) <= 1) revert NotFirstRoundAfter(roundId);
        (,,, uint256 previousUpdatedAt,) = feed.getRoundData(roundId - 1);
        if (previousUpdatedAt >= after_) revert NotFirstRoundAfter(roundId);
    }

    function _outcome(Direction direction, int128 price, int128 refPrice) private pure returns (Outcome) {
        if (price == refPrice) return Outcome.Flat;
        bool wentUp = price > refPrice;
        return wentUp == (direction == Direction.Up) ? Outcome.Hit : Outcome.Miss;
    }
}
