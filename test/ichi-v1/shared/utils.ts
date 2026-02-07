import { network } from "hardhat";

import { red, yellow } from "colorette";

import {
  SupportedChainId,
  isValidChainId,
} from "./chains";

import { BigNumber } from "ethers";

import { BLOCK_CONFIRMATIONS } from "./config";

export function overestimateGasLimit(Goriginal: number, maxRefundFraction: number): number {
  const excess = Goriginal * (maxRefundFraction / (1 - maxRefundFraction));
  return Math.floor(Goriginal + excess);
}

const e9Num = 1e9;
const e9 = BigInt(e9Num);
const e18 = e9 * e9;

export function multiply(x: BigNumber, y: number): BigNumber {
  if (y >= e9Num) {
    throw new Error("number y is too big");
  }
  return x.mul(BigInt(Math.floor(y * e9Num)) * e9).div(e18);
}

export function getActiveChainId(): SupportedChainId {
  const CHAIN_ID = process.env.CHAIN_ID ? parseInt(process.env.CHAIN_ID) : undefined;
  if (CHAIN_ID !== undefined && isValidChainId(CHAIN_ID)) {

    const chainId = network.config.chainId;

    if (chainId === SupportedChainId.HARDHAT) {
      console.log(yellow("Ignoring CHAIN_ID since IS_PURE_HARDHAT is set to true"));
      return chainId;
    }

    // .env CHAIN_ID must equal to network chainId
    if (CHAIN_ID !== chainId) {
      const message = `Expected CHAIN_ID === network.chainId; ${CHAIN_ID} !== ${chainId}`;
      console.error(red(message));
      throw new Error(message);
    }

    return CHAIN_ID
  } else {
    const message = "Invalid CHAIN_ID";
    console.error(red(message));
    throw new Error(message);
  }
}

export function sleep(ms: number): Promise<void> {
  console.log(`sleeping for ~${Math.floor(ms/1000)} seconds`);
  const promise = new Promise<void>(resolve => {
    setTimeout(() => {
      console.log("awoken");
      resolve();
    }, ms);
  });
  return promise;
};

export function isNetworkHardhat(): boolean {
  return network.name === "hardhat";
};

export function getBlockConfirmations(chainId: SupportedChainId): number {
  // if we're on hardhat since auto-mining is disabled by default we'll only wait for 1 block confirmation i.e. the same block that the tx was mined
  return isNetworkHardhat() ? 1 : BLOCK_CONFIRMATIONS[chainId];
};
