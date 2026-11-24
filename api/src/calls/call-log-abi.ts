import { parseAbi } from 'viem'

/** The parts of ICallLog the keeper and indexer use (contracts/src/interfaces/ICallLog.sol). */
export const callLogAbi = parseAbi([
  'struct Call { address author; uint40 committedAt; uint40 resolveAfter; uint8 marketId; uint8 direction; uint80 refRoundId; uint40 refUpdatedAt; uint80 resolvedRoundId; uint8 outcome; int128 refPrice; int128 gapAtCommit; int128 resolvedPrice; uint40 resolvedUpdatedAt; bytes32 reasonHash; uint128 multiplierAtCommit; }',
  'struct CallInput { string ticker; uint8 direction; bytes32 reasonHash; uint40 resolveAfter; }',
  'event CallCommitted(uint256 indexed callId, address indexed author, uint8 indexed marketId, uint8 direction, uint80 refRoundId, int128 refPrice, int128 gapAtCommit, uint40 refUpdatedAt, uint40 resolveAfter, bytes32 reasonHash)',
  'event CallResolved(uint256 indexed callId, address indexed author, uint8 indexed marketId, address resolver, uint80 roundId, int128 price, uint40 updatedAt, uint8 outcome)',
  'function getCall(uint256 callId) view returns (Call)',
  'function commitCall(string ticker, uint8 direction, bytes32 reasonHash, uint40 resolveAfter) returns (uint256)',
  'function commitCalls(CallInput[] inputs) returns (uint256[])',
  'function resolve(uint256 callId, uint80 roundId) returns (uint8)',
  'function resolveMany(uint256[] callIds, uint80[] roundIds) returns (uint8[])',
])

export const feedRoundsAbi = parseAbi([
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
  'function getRoundData(uint80 roundId) view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
])

/** Solidity enum order: Direction { Up, Down }, Outcome { Pending, Hit, Miss, Flat, Void }. */
export const DIRECTIONS = ['up', 'down'] as const
export const OUTCOMES = ['pending', 'hit', 'miss', 'flat', 'void'] as const
export type Outcome = (typeof OUTCOMES)[number]
