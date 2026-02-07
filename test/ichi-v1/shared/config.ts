import { SupportedChainId } from "./chains";

// Wait for this number of confirmations before proceeding
export const BLOCK_CONFIRMATIONS: Record<SupportedChainId, number> = {
  [SupportedChainId.ETHEREUM_MAINNET]: 3,
  [SupportedChainId.HEDERA_MAINNET]: 4,
  [SupportedChainId.HEDERA_TESTNET]: 4,
  [SupportedChainId.HARDHAT]: 1,
};

// Gas refund fraction for safe transactions
export const GAS_REFUND_FRACTION: Partial<Record<SupportedChainId, number>> = {
  [SupportedChainId.ETHEREUM_MAINNET]: 0.6,
  [SupportedChainId.HEDERA_MAINNET]: 0.6,
  [SupportedChainId.HEDERA_TESTNET]: 0.6,
};

// Max gas per transaction
export const MAX_GAS_PER_TRANSACTION: Partial<Record<SupportedChainId, number>> = {
  [SupportedChainId.HEDERA_MAINNET]: 15_000_000,
  [SupportedChainId.HEDERA_TESTNET]: 15_000_000,
};

// Chains with dysfunctional gas estimation (safeTxGas should be 0)
export const DYSFUNCTIONAL_GAS_ESTIMATION: Partial<Record<SupportedChainId, boolean>> = {
  [SupportedChainId.HEDERA_MAINNET]: true,
  [SupportedChainId.HEDERA_TESTNET]: true,
};
