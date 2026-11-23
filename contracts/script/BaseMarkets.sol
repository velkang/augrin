// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ICallLog} from "../src/interfaces/ICallLog.sol";

/// @notice The 10 Coinbase tokenized stocks on Base and their Aerodrome Slipstream USDC pools and Chainlink
/// feeds. Same values as chain/src/constants.ts (verified onchain 2026-11-21).
library BaseMarkets {
    address internal constant REGISTRY = 0x3f3E8cf41cdd3b1D118c16471aB0113DfDDd5CaD;
    uint256 internal constant COUNT = 10;

    uint8 internal constant STOCK_DECIMALS = 8;

    function all() internal pure returns (ICallLog.MarketInput[] memory markets) {
        markets = new ICallLog.MarketInput[](COUNT);
        markets[0] = ICallLog.MarketInput(
            "AAPL",
            0xb200000000000000000000C2e324d24d7eEcd1fb,
            STOCK_DECIMALS,
            0xF5FCB9CDAFcE67d50AfEf298F88E709d2B946BA6,
            0x787f13dEa48Db0897CbCDD985de77809D837F988
        );
        markets[1] = ICallLog.MarketInput(
            "AMZN",
            0xb200000000000000000000d9192b6B456483C2E8,
            STOCK_DECIMALS,
            0x532e0F46d1e528507FC9454d5847C231f23bDDf6,
            0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295
        );
        markets[2] = ICallLog.MarketInput(
            "GOOGL",
            0xb2000000000000000000002D0BA3164cc74f58B7,
            STOCK_DECIMALS,
            0x16c70F04C3080a127486Cdf5a4C33c066bBF47C3,
            0x5bF49E0ffA937CE2FfF033c739aD7C634c4D34F2
        );
        markets[3] = ICallLog.MarketInput(
            "META",
            0xb2000000000000000000008bC8786B856E61707C,
            STOCK_DECIMALS,
            0xd072410fa13D242e1d53721Bcf7AF02e3455DC96,
            0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D
        );
        markets[4] = ICallLog.MarketInput(
            "MSFT",
            0xB200000000000000000000Ab99cFa739E253872B,
            STOCK_DECIMALS,
            0x2740C0faAb738F6e346e545fDE02aEF9B1A01ee7,
            0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c
        );
        markets[5] = ICallLog.MarketInput(
            "MSTR",
            0xb2000000000000000000004884b426556b92883d,
            STOCK_DECIMALS,
            0x66DCd42E6314B287110922AE36cB2a8bdEECc153,
            0xB3cE282CD188b35DA0E38D8Bc7d58e33173D202a
        );
        markets[6] = ICallLog.MarketInput(
            "NVDA",
            0xb20000000000000000000078ee7ce2fE4908108C,
            STOCK_DECIMALS,
            0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC,
            0x04689a41629776563E6822F76f2e57D148d28513
        );
        markets[7] = ICallLog.MarketInput(
            "SNDK",
            0xb200000000000000000000397293Cb8cda9a10c5,
            STOCK_DECIMALS,
            0x2836e062a3fe75943a7F4A552E2365b98E414E75,
            0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA
        );
        markets[8] = ICallLog.MarketInput(
            "SPCX",
            0xb2000000000000000000007b9fcbd005511aCBd5,
            STOCK_DECIMALS,
            0x880dB7Dda4407D99508574E680d067D1164B3cFE,
            0x6A634B235903C4ad6376892180d6fF8612e3Fa68
        );
        markets[9] = ICallLog.MarketInput(
            "TSLA",
            0xb2000000000000000000001e800a7f5189430cD0,
            STOCK_DECIMALS,
            0x7A33000372f3F028f074182CCb9d16cBEEfBF920,
            0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4
        );
    }
}
