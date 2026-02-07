import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/signers";
import { red, yellow } from "colorette";
import { Signer } from "ethers";
import { getNamedAccounts, ethers } from "hardhat";
import { fallbackRpcUrls } from "./networks";
import { SupportedChainId } from "./chains";

// generalised function
async function getNamedSigners() {
    const namedAccounts = await getNamedAccounts();
    const signers: {[name: string]: SignerWithAddress} = {};
    for (const [name, address] of Object.entries(namedAccounts)) {
        signers[name] = await ethers.getSigner(address);
    }
    return signers;
};

export type ProjectSigners = {
    deployer: SignerWithAddress,
    governor: SignerWithAddress,
};

export async function getProjectSigners(): Promise<ProjectSigners> {
    return (await getNamedSigners()) as ProjectSigners
};

export function createSigner(jsonRpcUrl: string, privateKey: string): Signer {
    // Create a provider using the JSON-RPC URL
    const provider = new ethers.providers.JsonRpcProvider(jsonRpcUrl);
    // Create a wallet (which is a type of Signer) using the private key and provider
    const signer = new ethers.Wallet(privateKey, provider);
    return signer;
};

export async function createSignerWithRetry(
  chainId: SupportedChainId,
  privateKey: string,
  signerName: string,
  maxRetryTime: number = 10000 // 10 seconds max for all retries
): Promise<Signer | null> {
  const rpcUrls = fallbackRpcUrls[chainId];
  if (!rpcUrls || rpcUrls.length === 0) {
    console.log(red(`No RPC URLs available for chain ${chainId}`));
    return null;
  }

  const retryStartTime = Date.now();

  for (let i = 0; i < rpcUrls.length; i++) {
    // Check if we've exceeded max retry time
    if (Date.now() - retryStartTime > maxRetryTime) {
      console.log(red(`Timeout: Exceeded ${maxRetryTime}ms trying to connect to chain ${chainId}`));
      return null;
    }

    try {
      const signer = createSigner(rpcUrls[i], privateKey);

      // Test the connection with a timeout
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Connection timeout')), 5000) // 5 second timeout per RPC
      );

      await Promise.race([
        signer.getBalance(),
        timeoutPromise
      ]);

      return signer;
    } catch (error) {
      console.log(yellow(`Failed to connect to RPC ${i + 1}/${rpcUrls.length} for chain ${chainId}`));
      if (i === rpcUrls.length - 1) {
        console.log(red(`All RPC URLs failed for chain ${chainId}`));
        return null;
      }
    }
  }
  return null;
}

export enum SIGNER_VARS {
    DEPLOYER_PK = "DEPLOYER_PK",
    GOVERNOR1_PK = "GOVERNOR1_PK",
};
