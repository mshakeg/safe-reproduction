// Mainnet chains
export enum MainnetChainId {
  ETHEREUM_MAINNET = 1,
  HEDERA_MAINNET = 295,
}

// Testnet chains
export enum TestnetChainId {
  HEDERA_TESTNET = 296,
  HARDHAT = 31337,
}

export const SupportedChainId = {
  ...MainnetChainId,
  ...TestnetChainId,
} as const;

// Type for the combined chain IDs
export type SupportedChainId = MainnetChainId | TestnetChainId;

// Helper functions to check chain type
export function isMainnet(chainId: SupportedChainId): chainId is MainnetChainId {
  return chainId in MainnetChainId;
}

export function isTestnet(chainId: SupportedChainId): chainId is TestnetChainId {
  return chainId in TestnetChainId;
}

export const MAINNET_CHAIN_IDS = Object.values(MainnetChainId).filter(v => typeof v === 'number') as MainnetChainId[];
export const TESTNET_CHAIN_IDS = Object.values(TestnetChainId).filter(v => typeof v === 'number') as TestnetChainId[];

export const chainNames: Record<SupportedChainId, string> = {
  [SupportedChainId.ETHEREUM_MAINNET]: "mainnet",
  [SupportedChainId.HEDERA_MAINNET]: "hedera-mainnet",
  [SupportedChainId.HEDERA_TESTNET]: "hedera-testnet",
  [SupportedChainId.HARDHAT]: "hardhat",
};

export function isValidChainId(chainId: number): chainId is SupportedChainId {
  return Object.values(SupportedChainId).includes(chainId);
}
