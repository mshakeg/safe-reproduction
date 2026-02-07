// - - - - - - - - - - - START: LOGIC TO OVERRIDE node-fetch - - - - - - - - - - -
import originalFetch, { RequestInfo, RequestInit, Response } from "node-fetch";

function isCustomNetworkUrl(url: string): boolean {
  return url.includes("/v1/chains/");
}

function modifyUrlForCustomNetworks(url: string, method: string): string {
  const proposeTxServicePattern = /\/v1\/chains\/(\d+)\/(api\/v1\/)?safes\/(.*?)\/multisig-transactions\//;
  if (method.toLowerCase() === "post" && proposeTxServicePattern.test(url)) {
    url = url.replace(proposeTxServicePattern, "/v1/chains/$1/transactions/$3/propose/");
  }
  return url.replace("/api/v1/", "/");
}

const originalFetchCopy = originalFetch.bind({});

async function patchedFetch(url: RequestInfo, init?: RequestInit): Promise<Response> {
  let modifiedUrl = url;
  let modifiedInit = { ...init };

  if (typeof url === "string" && init && init.body && typeof init.body === "string") {
    let method = init.method ? init.method.toUpperCase() : "GET";

    if (isCustomNetworkUrl(url)) {
      modifiedUrl = modifyUrlForCustomNetworks(url, method);

      const proposeTxServicePattern = /\/v1\/chains\/(\d+)\/(api\/v1\/)?transactions\/(.*?)\/propose\//;
      if (method === "POST" && proposeTxServicePattern.test(modifiedUrl)) {
        let bodyObj = JSON.parse(init.body);
        let customBodyObj = {
          to: bodyObj.to,
          value: bodyObj.value.toString(),
          data: bodyObj.data,
          nonce: bodyObj.nonce.toString(),
          operation: bodyObj.operation,
          safeTxGas: bodyObj.safeTxGas.toString(),
          baseGas: bodyObj.baseGas.toString(),
          gasPrice: bodyObj.gasPrice.toString(),
          gasToken: bodyObj.gasToken,
          refundReceiver: bodyObj.refundReceiver,
          safeTxHash: bodyObj.contractTransactionHash,
          sender: bodyObj.sender,
          signature: bodyObj.signature,
          origin: bodyObj.origin,
        };
        modifiedInit.body = JSON.stringify(customBodyObj);
      }
    }
  }

  const response = await originalFetchCopy(modifiedUrl, modifiedInit);
  return response;
}

const nodeFetchModule = require("node-fetch") as any;
require.cache[require.resolve("node-fetch")]!.exports = Object.assign(nodeFetchModule, {
  default: patchedFetch,
  ...patchedFetch
});
// - - - - - - - - - - - END: LOGIC TO OVERRIDE node-fetch - - - - - - - - - - -

import "hardhat-tracer";
import "@nomicfoundation/hardhat-toolbox";
import "@openzeppelin/hardhat-upgrades";
import { config as dotenvConfig } from "dotenv";
import "hardhat-deploy";
import { vars } from "hardhat/config";
import type { HardhatUserConfig } from "hardhat/config";
import type { HardhatNetworkChainsUserConfig, NetworkUserConfig } from "hardhat/types";
import { resolve } from "path";
import { SupportedChainId, isValidChainId, chainNames } from "./test/ichi-v1/shared/chains";
import { ProjectSigners } from "./test/ichi-v1/shared/signers";
import { fallbackRpcUrls } from "./test/ichi-v1/shared/networks";

const dotenvConfigPath: string = process.env.DOTENV_CONFIG_PATH || "./.env";
dotenvConfig({ path: resolve(__dirname, dotenvConfigPath) });

const deployerPK: string | undefined = vars.get("DEPLOYER_PK");
const governorPK: string | undefined = vars.get("GOVERNOR1_PK");

const hasPKs = deployerPK && governorPK;

if (!hasPKs) {
  throw new Error("Please set your PKs using: npx hardhat vars set DEPLOYER_PK and GOVERNOR1_PK");
}

const infuraApiKey: string | undefined = process.env.INFURA_API_KEY;
if (!infuraApiKey) {
  throw new Error("Please set your INFURA_API_KEY in a .env file");
}

const isPureHardhat: boolean = process.env.IS_PURE_HARDHAT === 'true';

const CHAIN_ID = process.env.CHAIN_ID ? parseInt(process.env.CHAIN_ID) : undefined;

if (!isPureHardhat && (CHAIN_ID === undefined || !isValidChainId(CHAIN_ID))) {
  throw new Error(`CHAIN_ID ${CHAIN_ID} is not supported`);
}

const forkChain: SupportedChainId | undefined = CHAIN_ID;

if (!isPureHardhat && forkChain === SupportedChainId.HARDHAT) {
  throw new Error("It doesn't make sense for the forkChain to be HARDHAT");
}
console.log("IS_PURE_HARDHAT:", isPureHardhat);

function getAccounts(): string[] {
  // hasPKs is already validated above, so these are guaranteed to be defined
  return [deployerPK!, governorPK!];
}

const defaultRpcUrls: Record<SupportedChainId, string> = {
  [SupportedChainId.ETHEREUM_MAINNET]: fallbackRpcUrls[SupportedChainId.ETHEREUM_MAINNET][0],
  [SupportedChainId.HEDERA_MAINNET]: fallbackRpcUrls[SupportedChainId.HEDERA_MAINNET][0],
  [SupportedChainId.HEDERA_TESTNET]: fallbackRpcUrls[SupportedChainId.HEDERA_TESTNET][0],
  [SupportedChainId.HARDHAT]: fallbackRpcUrls[SupportedChainId.HARDHAT][0],
};

const infuraSupportedNetworks: Partial<Record<SupportedChainId, boolean>> = {
  [SupportedChainId.ETHEREUM_MAINNET]: true,
};

function getChainUrl(chainId: SupportedChainId): string {
  if (infuraSupportedNetworks[chainId]) {
    if (chainId === forkChain) {
      console.log("Using Infura URL for Forked Network");
    }
    return `https://${chainNames[chainId]}.infura.io/v3/${infuraApiKey}`;
  }
  return defaultRpcUrls[chainId];
}

const accounts = getAccounts();
console.log("accounts:", accounts.length);

function getChainConfig(chainId: SupportedChainId): NetworkUserConfig {
  const jsonRpcUrl = getChainUrl(chainId);
  return {
    accounts: accounts,
    chainId,
    url: jsonRpcUrl,
    timeout: 60_000
  };
}

const chainConfigs = Object.entries(chainNames).reduce((config, [chainIdString, chainName]) => {
  const chainId = Number(chainIdString);
  if (isValidChainId(chainId)) {
    config[chainName] = getChainConfig(chainId);
    return config;
  } else {
    throw new Error("Invalid chainId");
  }
}, {} as Record<string, NetworkUserConfig>);

function getForkChainConfig(chain: SupportedChainId): { url: string; blockNumber?: number; } {
  const jsonRpcUrl = getChainUrl(chain);
  return { url: jsonRpcUrl };
}

const commonHardforkHistory = { london: 1 };

const chainsConfiguration: HardhatNetworkChainsUserConfig = Object.values(SupportedChainId)
  .filter((value): value is SupportedChainId => typeof value === "number")
  .reduce<HardhatNetworkChainsUserConfig>((chains, chainId) => {
    chains[chainId] = { hardforkHistory: commonHardforkHistory };
    return chains;
  }, {});

type NamedAccounts = { [K in keyof ProjectSigners]: number; };

const namedAccounts: NamedAccounts = {
  deployer: 0,
  governor: 1,
};

const config: HardhatUserConfig = {
  defaultNetwork: "hardhat",
  namedAccounts,
  etherscan: {
    apiKey: {
      mainnet: process.env.ETHERSCAN_API_KEY || "",
    },
  },
  gasReporter: {
    currency: "USD",
    enabled: process.env.REPORT_GAS ? true : false,
    excludeContracts: [],
    src: "./contracts",
  },
  networks: {
    ...chainConfigs,
    hardhat: {
      chains: chainsConfiguration,
      forking: isPureHardhat ? undefined : getForkChainConfig(forkChain!),
      chainId: isPureHardhat ? SupportedChainId.HARDHAT : forkChain,
      accounts: [
        { privateKey: deployerPK, balance: "1000000000000000000000" },
        { privateKey: governorPK, balance: "1000000000000000000000" },
      ],
    },
  },
  paths: {
    artifacts: "./artifacts",
    cache: "./cache",
    sources: "./contracts",
    tests: "./test",
  },
  solidity: {
    compilers: [
      {
        version: "0.7.6",
        settings: {
          optimizer: { enabled: true, runs: 200 },
        },
      },
    ],
  },
  typechain: {
    outDir: "types",
  },
  mocha: {
    timeout: 3600_000,
  },
};

export default config;
