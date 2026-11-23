// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title Augrin CallLog
/// @notice Direction calls on Coinbase tokenized stocks, made while Wall Street is closed and settled from
/// Chainlink by anyone. Holds no funds. Markets are append-only: nobody can change or remove one.
interface ICallLog {
    /// @notice Up: the first feed price at or after `resolveAfter` is above the reference price. Down: below.
    enum Direction {
        Up,
        Down
    }

    enum Outcome {
        Pending,
        Hit,
        Miss,
        Flat,
        // Unresolvable: the multiplier changed (corporate action) or nobody resolved it within VOID_AFTER.
        Void
    }

    /// @dev Fixed in the constructor.
    struct Market {
        address token;
        address pool;
        address feed;
        bool stockIsToken0;
        uint8 stockDecimals;
        uint8 quoteDecimals;
        uint8 feedDecimals;
    }

    /// @dev Constructor input. Coinbase stock tokens (B20) are native to the Base node, so their decimals are
    /// passed in rather than read: local EVMs (forge, anvil) can't execute them.
    struct MarketInput {
        string ticker;
        address token;
        uint8 stockDecimals;
        address pool;
        address feed;
    }

    struct Call {
        address author;
        uint40 committedAt;
        uint40 resolveAfter;
        uint8 marketId;
        Direction direction;
        // The feed's latest round at commit: the price the call is measured against.
        uint80 refRoundId;
        uint40 refUpdatedAt;
        uint80 resolvedRoundId;
        Outcome outcome;
        int128 refPrice;
        // gap() at commit, 18 decimals, so anyone can apply a threshold to any author's record.
        int128 gapAtCommit;
        int128 resolvedPrice;
        uint40 resolvedUpdatedAt;
        bytes32 reasonHash;
        // Registry multiplier at commit, 18 decimals. If it differs at resolve, the call is void.
        uint128 multiplierAtCommit;
    }

    struct CallInput {
        string ticker;
        Direction direction;
        bytes32 reasonHash;
        uint40 resolveAfter;
    }

    struct GapInfo {
        // 30-minute TWAP of the pool, in quote units (USDC), 18 decimals.
        uint256 twapPrice;
        // The feed's latest answer, 18 decimals. It already includes the token's multiplier.
        uint256 feedPrice;
        uint80 feedRoundId;
        int256 feedAnswer;
        uint256 feedUpdatedAt;
        // From the registry, 18 decimals. For context only: it is not applied to the gap.
        uint256 multiplier;
        bool paused;
        // twapPrice / feedPrice - 1, 18 decimals.
        int256 gap;
    }

    event MarketAdded(uint8 indexed id, string ticker, address token, address pool, address feed);
    event AdderRenounced(address indexed adder);

    event CallCommitted(
        uint256 indexed callId,
        address indexed author,
        uint8 indexed marketId,
        Direction direction,
        uint80 refRoundId,
        int128 refPrice,
        int128 gapAtCommit,
        uint40 refUpdatedAt,
        uint40 resolveAfter,
        bytes32 reasonHash
    );

    /// @notice Also emitted for voided calls (roundId, price and updatedAt are 0 when voided after expiry).
    event CallResolved(
        uint256 indexed callId,
        address indexed author,
        uint8 indexed marketId,
        address resolver,
        uint80 roundId,
        int128 price,
        uint40 updatedAt,
        Outcome outcome
    );

    error UnknownTicker(string ticker);
    error UnknownCall(uint256 callId);
    error OraclePaused(address token);
    error FeedNotHeld(uint256 updatedAt, uint256 minHeldSeconds);
    error BadResolveAfter(uint40 resolveAfter);
    error BadAnswer(int256 answer);
    error AlreadyResolved(uint256 callId);
    error NotFirstRoundAfter(uint80 roundId);
    error WrongPhase(uint80 roundId);
    error TooEarlyToVoid(uint256 callId);
    error LengthMismatch();
    error BadMarket(uint256 index);
    error UnknownMarket(uint8 id);
    error ZeroRegistry();
    error NotAdder(address caller);
    error MarketLimit();

    function TWAP_WINDOW() external view returns (uint32);
    function MIN_HELD_SECONDS() external view returns (uint256);
    function MAX_RESOLVE_DELAY() external view returns (uint256);
    function MIN_LEAD_SECONDS() external view returns (uint256);
    function VOID_AFTER() external view returns (uint256);

    function adder() external view returns (address);
    /// @notice Appends a market (adder only). Existing markets and calls are never affected.
    function addMarket(MarketInput calldata input) external returns (uint8 id);
    function renounceAdder() external;

    function marketCount() external view returns (uint256);
    function marketId(string calldata ticker) external view returns (uint8);
    function market(uint8 id) external view returns (string memory ticker, Market memory info);

    /// @notice The pool's 30-minute TWAP versus the feed, minus one, 18 decimals. Reverts while paused.
    /// @dev A 30-minute TWAP on a thin weekend pool can be moved by a determined trader. Treat it as a signal,
    /// not as a price to settle funds against.
    function gap(string calldata ticker) external view returns (int256);
    function gapInfo(string calldata ticker) external view returns (GapInfo memory);

    function commitCall(string calldata ticker, Direction direction, bytes32 reasonHash, uint40 resolveAfter)
        external
        returns (uint256 callId);
    function commitCalls(CallInput[] calldata inputs) external returns (uint256[] memory callIds);

    /// @notice Settles a call with `roundId`, which must be the feed's first update at or after `resolveAfter`.
    function resolve(uint256 callId, uint80 roundId) external returns (Outcome);
    function resolveMany(uint256[] calldata callIds, uint80[] calldata roundIds)
        external
        returns (Outcome[] memory);

    /// @notice Marks a call Void once VOID_AFTER has passed since its resolveAfter without a resolution.
    function voidCall(uint256 callId) external;

    function callCount() external view returns (uint256);
    function getCall(uint256 callId) external view returns (Call memory);
}
