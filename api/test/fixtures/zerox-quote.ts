import { ALLOWANCE_HOLDER, USDC } from '@augrin/chain'
import { encodeFunctionData, parseAbi, type Address, type Hex } from 'viem'

export const SETTLER: Address = '0x5ce929ddb01804bff35b2f5c77b735bdb094aac8'
const execAbi = parseAbi(['function exec(address operator, address token, uint256 amount, address target, bytes data) payable returns (bytes)'])

/** AllowanceHolder.exec calldata as 0x returns it (settler as operator and target). */
export const execData = (token: string, amount: string, o: { operator?: Address } = {}): Hex =>
  encodeFunctionData({ abi: execAbi, functionName: 'exec', args: [o.operator ?? SETTLER, token as Address, BigInt(amount), SETTLER, '0x1234'] })

/** Shape of a 0x v2 allowance-holder quote (fields Augrin reads), modelled on the live NVDAc quote of 2026-11-21. */
export function zeroExQuoteBody(o: {
  sellToken?: string
  buyToken?: string
  sellAmount?: string
  buyAmount?: string
  minBuyAmount?: string
  integratorFee?: string
  zeroExFee?: string
  allowance?: { actual: string; spender: string } | null
  balance?: { token: string; actual: string; expected: string } | null
  to?: string
  value?: string
  data?: string
  liquidityAvailable?: boolean
} = {}) {
  const sellToken = o.sellToken ?? USDC
  const sellAmount = o.sellAmount ?? '100000000'
  return {
    liquidityAvailable: o.liquidityAvailable ?? true,
    sellToken,
    buyToken: o.buyToken ?? '0xb20000000000000000000078ee7ce2fe4908108c',
    sellAmount,
    buyAmount: o.buyAmount ?? '75000000',
    minBuyAmount: o.minBuyAmount ?? '74250000',
    fees: {
      integratorFee: { amount: o.integratorFee ?? '250000', token: USDC, type: 'volume' },
      zeroExFee: { amount: o.zeroExFee ?? '150000', token: USDC, type: 'volume' },
      gasFee: null,
    },
    issues: {
      allowance: o.allowance === undefined ? null : o.allowance,
      balance: o.balance === undefined ? null : o.balance,
      simulationIncomplete: false,
      invalidSourcesPassed: [],
    },
    route: { fills: [{ from: USDC, to: '0xb2', source: 'Aero_Slipstream', proportionBps: '10000' }], tokens: [] },
    transaction: { to: o.to ?? ALLOWANCE_HOLDER, data: o.data ?? execData(sellToken, sellAmount), gas: '310000', gasPrice: '10000000', value: o.value ?? '0' },
    zid: '0xtest',
  }
}
