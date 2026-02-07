import { MainnetChainId, SupportedChainId, TestnetChainId } from "../chains";
import { ContractNetworksConfig } from "@safe-global/protocol-kit";

export const SAFE_TRANSACTION_SERVICES: Partial<Record<SupportedChainId, string>> = {
  [SupportedChainId.ETHEREUM_MAINNET]: "https://safe-transaction-mainnet.safe.global",
  // Managed by Palmera
  [SupportedChainId.HEDERA_MAINNET]: "https://prod.hedera-mainnet-client-gateway.keypersafe.xyz/v1/chains/295",
};

enum UnofficallySupportedChain {
  HEDERA_TESTNET = TestnetChainId.HEDERA_TESTNET,
  HEDERA_MAINNET = MainnetChainId.HEDERA_MAINNET,
  ETHEREUM_MAINNET = MainnetChainId.ETHEREUM_MAINNET,
}

const CANONICAL_CONFIG_BASE = {
  safeProxyFactoryAddress: '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2',
  multiSendAddress: '0xA238CBeb142c10Ef7Ad8442C6D1f9E89e07e7761',
  multiSendCallOnlyAddress: '0x40A2aCCbd92BCA938b02010E17A5b8929b49130D',
  fallbackHandlerAddress: '0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4',
  signMessageLibAddress: '0xA65387F16B013cf2Af4605Ad8aA5ec25a2cbA3a2',
  createCallAddress: '0x7cbB62EaA69F79e6873cD1ecB2392971036cFAa4',
  simulateTxAccessorAddress: '0x59AD6735bCd8152B84860Cb256dD9e96b85F69Da'
};

const EIP155_CONFIG_BASE = {
  safeProxyFactoryAddress: '0xC22834581EbC8527d974F8a1c97E1bEA4EF910BC',
  multiSendAddress: '0x998739BFdAAdde7C933B942a68053933098f9EDa',
  multiSendCallOnlyAddress: '0xA1dabEF33b3B82c7814B6D82A79e50F4AC44102B',
  fallbackHandlerAddress: '0x017062a1dE2FE6b99BE3d9d37841FeD19F573804',
  signMessageLibAddress: '0x98FFBBF51bb33A056B08ddf711f289936AafF717',
  createCallAddress: '0xB19D6FFc2182150F8Eb585b79D4ABcd7C5640A9d',
  simulateTxAccessorAddress: '0x727a77a074D1E6c4530e814F89E618a3298FC044'
};

const EIP155_CONFIG_L1 = {
  safeMasterCopyAddress: '0x69f4D1788e39c87893C980c06EdF4b7f686e2938',
  ...EIP155_CONFIG_BASE,
};

const CANONICAL_CONFIG_L1 = {
  safeMasterCopyAddress: '0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552',
  ...CANONICAL_CONFIG_BASE,
};

export const contractNetworks: ContractNetworksConfig = {
  [UnofficallySupportedChain.ETHEREUM_MAINNET]: EIP155_CONFIG_L1,
  [UnofficallySupportedChain.HEDERA_TESTNET]: EIP155_CONFIG_L1,
  [UnofficallySupportedChain.HEDERA_MAINNET]: CANONICAL_CONFIG_L1,
};
