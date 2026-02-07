import { SupportedChainId } from "./chains";

export const fallbackRpcUrls: Record<SupportedChainId, string[]> = {
  [SupportedChainId.ETHEREUM_MAINNET]: [
    "https://rpc.mevblocker.io/fullprivacy",
    "https://rpc.mevblocker.io/fast",
    "https://rpc.mevblocker.io",
    "https://ethereum-rpc.publicnode.com",
    "https://cloudflare-eth.com",
    "https://eth.llamarpc.com"
  ],
  [SupportedChainId.HEDERA_MAINNET]: [
    "https://mainnet.hashio.io/api",
    "https://295.rpc.thirdweb.com",
  ],
  [SupportedChainId.HEDERA_TESTNET]: [
    "https://testnet.hashio.io/api"
  ],
  [SupportedChainId.HARDHAT]: [
    "http://127.0.0.1:8545"
  ],
};
