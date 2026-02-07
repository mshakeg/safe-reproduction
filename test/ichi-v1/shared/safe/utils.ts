import Safe, { EthersAdapter, PREDETERMINED_SALT_NONCE, SafeAccountConfig, SafeFactory, EthSafeSignature } from "@safe-global/protocol-kit";
import SafeApiKit from "@safe-global/api-kit";
import { MetaTransactionData, SafeSignature, SafeTransaction, SafeTransactionDataPartial } from "@safe-global/safe-core-sdk-types";

import { blue, green, red, yellow } from 'colorette';

import { BigNumber, Signer } from "ethers";
import { ethers } from "hardhat";
import { setBalance } from "@nomicfoundation/hardhat-network-helpers";

import { SAFE_TRANSACTION_SERVICES, contractNetworks } from "./config";
import { SupportedChainId } from "../chains";
import { isNetworkHardhat, multiply, overestimateGasLimit, sleep } from "../utils";
import { DYSFUNCTIONAL_GAS_ESTIMATION, GAS_REFUND_FRACTION, MAX_GAS_PER_TRANSACTION } from "../config";
import { EventDecoder } from "../decoder";
import { IGnosisSafe, IGnosisSafe__factory, ISimulateTxAccessor, ISimulateTxAccessor__factory } from "../../../../types";
import { HardwareWalletWebInterface } from "../hardware-wallet-web-interface";

function decodeRevertData(revertData: string) {
  if (revertData && revertData.length >= 194) {
    // 0x + 96 bytes (32 bytes each for success flag, offset, and at least one more field)
    // Decode the success flag of simulateAndRevert
    const [success] = ethers.utils.defaultAbiCoder.decode(["bool"], revertData.slice(0, 66));

    if (!success) {
      const message = "simulateAndRevert failed";
      console.error(red(message));
      throw new Error(message);
    }

    // The actual data starts at position 128 (0x80)
    const simulateReturnData = "0x" + revertData.slice(130);

    // Decode the returned data from simulate function
    const [estimate, simulateSuccess, returnData] = ethers.utils.defaultAbiCoder.decode(
      ["uint256", "bool", "bytes"],
      simulateReturnData,
    );

    if (!simulateSuccess) {
      console.error(red("Safe simulation failed with:"));
      console.log(returnData);
    }

    return {
      success: simulateSuccess,
      gasUsed: Number(estimate),
      returndata: returnData,
    };
  } else if (revertData && revertData.length === 130) {
    // 0x + 64 bytes (32 bytes each for success flag and empty data)
    // Decode the success flag of simulateAndRevert
    const [success] = ethers.utils.defaultAbiCoder.decode(["bool"], revertData.slice(0, 66));
    return {
      success,
      gasUsed: 0,
      returndata: "",
    };
  } else {
    const message = "Invalid revertData length";
    console.error(message, red(revertData));
    throw new Error(message);
  }
}

const simulateTx = async (
  safe: IGnosisSafe,
  simulateTxAccessor: ISimulateTxAccessor,
  safeTx: SafeTransaction,
  overrides?: any,
): Promise<{
  success: boolean;
  gasUsed: number;
  returndata: string;
}> => {
  try {
    const simulateTxAccessorAddress = simulateTxAccessor.address;
    const simulateSafeTxEncodedPayload = simulateTxAccessor.interface.encodeFunctionData("simulate", [
      safeTx.data.to,
      safeTx.data.value,
      safeTx.data.data,
      safeTx.data.operation,
    ]);
    await safe.callStatic.simulateAndRevert(simulateTxAccessorAddress, simulateSafeTxEncodedPayload, overrides || {}); // must revert
  } catch (error: any) {
    const revertData = error.data;
    // NOTE: there's no way to extract the revert reason/bytes from this data, it's NOT there
    const decodedRevertData = decodeRevertData(revertData);
    return decodedRevertData;
  }
  throw new Error("simulateAndRevert must revert");
};

export class SafeManager {
  public safeAddress!: string; // will be defined in initializeSafe

  public safe?: Safe;

  private ethAdapter: EthersAdapter;
  private safeService?: SafeApiKit;
  private signer: Signer;
  private gasRefundFraction: number | undefined;
  private maxGasPerTx: number | undefined;
  private chainId: SupportedChainId | undefined;
  private sleepAfterInvalidTx: number;

  constructor(signer: Signer, sleepAfterInvalidTx: number = 600_000) {
    this.signer = signer;
    this.sleepAfterInvalidTx = sleepAfterInvalidTx;
    this.ethAdapter = new EthersAdapter({
      ethers,
      signerOrProvider: this.signer,
    });
  }

  canProposeTransaction(): boolean {
    return !!this.safeService;
  }

  async createSafe(owners: string[], threshold: number): Promise<string> {
    const safeFactory = await SafeFactory.create({ ethAdapter: this.ethAdapter, contractNetworks });

    // Config of the deployed Safe
    const safeAccountConfig: SafeAccountConfig = {
      owners,
      threshold,
    };
    const saltNonce = PREDETERMINED_SALT_NONCE;

    // Predict deployed address
    const predictedDeploySafeAddress = await safeFactory.predictSafeAddress(safeAccountConfig, saltNonce);

    console.log("Predicted deployed Safe address:", predictedDeploySafeAddress);

    function callback(txHash: string) {
      console.log("Transaction hash:", txHash);
    }

    // Deploy Safe
    const safe = await safeFactory.deploySafe({
      safeAccountConfig,
      saltNonce,
      callback,
      // NOTE: some reasons it may fail to deploy is due to the predicted safe address being the same as an already deployed safe
      // To fix this, shuffle the order of the initial owner list
      // options: {
      //   gasLimit: 6_000_000
      // }
    });

    const safeAddress = await safe.getAddress();
    console.log("Deployed Safe:", safeAddress);
    return safeAddress;
  }

  async initializeSafe(_safeAddress: string): Promise<void> {

    // TODO: investigate if this function is slow

    // checksum the address(this is a requirement by the safe tx service backend)
    const safeAddress = ethers.utils.getAddress(_safeAddress);
    if (!this.ethAdapter) {
      throw new Error('EthersAdapter is not initialized');
    }
    this.safe = await Safe.create({
      ethAdapter: this.ethAdapter,
      safeAddress,
      contractNetworks
    });
    this.safeAddress = safeAddress;

    if (isNetworkHardhat()) {
      await setBalance(safeAddress, 1000n ** 18n);
    }

    // NOTE: in a hardhat fork getChainId will fetch the chainId for the forked network
    const chainId = (await this.ethAdapter.getChainId()) as SupportedChainId;

    this.chainId = chainId;
    this.gasRefundFraction = GAS_REFUND_FRACTION[chainId];
    this.maxGasPerTx = MAX_GAS_PER_TRANSACTION[chainId];

    const txServiceUrl = SAFE_TRANSACTION_SERVICES[chainId];
    if (txServiceUrl) {
      this.safeService = new SafeApiKit({
        txServiceUrl,
        ethAdapter: this.ethAdapter,
      });
    } else {
      console.warn(`Safe transaction service does not exist for chain ${chainId}`);
    }
  }

  private getInitializedSafe(): Safe {
    if (!this.safe) {
      throw new Error('Safe is not initialized');
    }
    return this.safe;
  }

  async estimateGas(safeTransactionData: SafeTransactionDataPartial | MetaTransactionData[], safeTransactionLocalClone: SafeTransaction): Promise<number> {
    const safe = this.getInitializedSafe();
    const minimumGasRefundFraction = 0.4;
    const gasRefundFraction = this.gasRefundFraction ?? minimumGasRefundFraction;

    const safeVersion = await safe.getContractVersion();
    console.log("safe version:", safeVersion);

    const canonicalSimulatorTxAccessors = [
      '0x727a77a074D1E6c4530e814F89E618a3298FC044', // EIP155
      '0x59AD6735bCd8152B84860Cb256dD9e96b85F69Da', // CANONICAL
    ];

    const contractManager = await safe.getContractManager();
    const contractNetworks = contractManager.contractNetworks!
    const contracts = contractNetworks[this.chainId!];

    let simulateTxAccessorAddress: string;

    if (!contracts || !("simulateTxAccessorAddress" in contracts)) {
      console.warn(yellow('NOTE: No simulateTxAccessorAddress in config, will attempt canonical in order to properly simulate a Safe tx this is required'));
      simulateTxAccessorAddress = canonicalSimulatorTxAccessors[0];
    } else {
      simulateTxAccessorAddress = contracts.simulateTxAccessorAddress;
    }

    if (safeVersion === "1.3.0" || safeVersion === "1.4.1") {

      const gnosisSafe = IGnosisSafe__factory.connect(this.safeAddress, this.signer.provider!);
      const simulateTxAccessor = ISimulateTxAccessor__factory.connect(simulateTxAccessorAddress, this.signer.provider!);

      const simulationResult = await simulateTx(gnosisSafe, simulateTxAccessor, safeTransactionLocalClone);

      if (!simulationResult.success) {
        // NOTE: if the simulationResult for some reason then manually estimate gas with option 1
        throw new Error("Safe transaction simulation failed");
      }

        console.log("gasEstimate(all):", simulationResult.gasUsed);
        const overestimatedGas = overestimateGasLimit(simulationResult.gasUsed, gasRefundFraction);
        console.log("overestimatedGas(all):", overestimatedGas);

      return overestimatedGas;

    } else {

      console.warn(yellow("WARNING: Not using a tested safeVersion, so doing gas estimation one call at a time"));

      const safeAddress = this.safeAddress;

      let impersonatedSafe: Signer;

      const isHardhat = isNetworkHardhat();

      if (isHardhat) {
        impersonatedSafe = await ethers.getImpersonatedSigner(safeAddress);
        // impersonatedSafe = await ethers.getSigner(safeAddress);
      }

      // Check if safeTransactionData is an array of MetaTransactionData
      if (Array.isArray(safeTransactionData)) {

        if (safeTransactionData.length === 0) {
          throw new Error("safeTransactionData is empty");
        }

        // If so, we'll store the total gas estimate here
        let totalGasEstimate = 0;

        for (const index in safeTransactionData) {
          const tx = safeTransactionData[index];
          // Extract "to", "value", and "data" from each transaction
          const {
            to,
            value,
            data
          } = tx;

          // Create the transaction object for each tx
          const transaction = {
            to: to,
            value: value,
            data: data,
            from: safeAddress
          };

          // Estimate the gas for each transaction
          const gasEstimate = (await ethers.provider.estimateGas(transaction)).toNumber();

          console.log("gasEstimate:", gasEstimate);

          // Check for maxGasPerTx for each transaction if needed
          if (this.maxGasPerTx && gasEstimate > this.maxGasPerTx) {
            throw new Error(`gasEstimate for a transaction exceeds maxGasPerTx: ${gasEstimate}`);
          }

          // since we're potentially doing many txs we don't want to go above the max tx gas limit so we use a lower gasRefundFraction
          const overestimatedTotalGas = overestimateGasLimit(gasEstimate, minimumGasRefundFraction);

          console.log("overestimatedTotalGas:", overestimatedTotalGas);

          if (isHardhat) {
            const safeTx = await impersonatedSafe!.sendTransaction({
              ...transaction,
              gasLimit: overestimatedTotalGas
            });
            const safeRc = await safeTx.wait();
            const decodedLogs = await EventDecoder.decodeLogs(safeRc.logs);
            console.log(`\n - - - - SIMULATED LOGS(${index}):`);
            console.log(decodedLogs);
          }

          // Add the individual gas estimate to the total
          totalGasEstimate += overestimatedTotalGas;
        }

        console.log("totalGasEstimate:", totalGasEstimate);

        return totalGasEstimate;

      } else {

        const {
          to,
          value,
          data,
        } = safeTransactionData;

        // Create the transaction object
        const transaction = {
          to: to,
          value: value,
          data: data,
          from: safeAddress
        };

        // Estimate the gas using the impersonated signer
        const gasEstimate = (await ethers.provider.estimateGas(transaction)).toNumber();

        if (this.maxGasPerTx && gasEstimate > this.maxGasPerTx) {
          throw new Error("gasEstimate exceeds maxGasPerTx");
        }

        // TODO: consider capping overestimatedGas at this.maxGasPerTx
        const overestimatedGas = overestimateGasLimit(gasEstimate, gasRefundFraction);

        if (isHardhat) {
          const safeTx = await impersonatedSafe!.sendTransaction({
            ...transaction,
            gasLimit: overestimatedGas
          });
          const safeRc = await safeTx.wait();
          const decodedLogs = await EventDecoder.decodeLogs(safeRc.logs);
          console.log(`\n - - - - SIMULATED LOGS:`);
          console.log(decodedLogs);
        }

        return overestimatedGas;
      }
    }
  }

  private checksumTxAddresses(safeTransactionData: SafeTransactionDataPartial | MetaTransactionData[]): SafeTransactionDataPartial | MetaTransactionData[] {
    // console.log("safeTransactionData before:");
    // console.log(safeTransactionData)
    if (Array.isArray(safeTransactionData)) {
      for (const safeTx of safeTransactionData) {
        safeTx.to = ethers.utils.getAddress(safeTx.to);
      }
    } else {
      safeTransactionData.to = ethers.utils.getAddress(safeTransactionData.to);
    }
    // console.log("safeTransactionData after:");
    // console.log(safeTransactionData);
    return safeTransactionData;
  }

  getDysfunctionalChain(): boolean {
    const dysfunctionalGasEstimation = DYSFUNCTIONAL_GAS_ESTIMATION[this.chainId!];
    if (dysfunctionalGasEstimation) {
      console.log(red("NOTE: chain does not have functional gas estimation"));
    }
    return dysfunctionalGasEstimation === true ? true : false;
  }

  // NOTE: In certain cases we don't want to attemptGasEstimation as we want to simply sign a tx as is
  async createSafeTransaction(safeTransactionData: SafeTransactionDataPartial | MetaTransactionData[], attemptGasEstimation: boolean = true): Promise<SafeTransaction> {
    const safe = this.getInitializedSafe();

    safeTransactionData = this.checksumTxAddresses(safeTransactionData);

    // if multiSend then onlyCalls = true; https://github.com/safe-global/safe-core-sdk/issues/1168
    const isMultiSend = Array.isArray(safeTransactionData);

    const safeTransaction = await safe.createTransaction({ safeTransactionData: safeTransactionData, onlyCalls: isMultiSend });
    const safeTransactionLocalClone = await safe.createTransaction({ safeTransactionData: safeTransactionData, onlyCalls: isMultiSend });

    if (Array.isArray(safeTransactionData)) {
      console.log("allTxs length:", safeTransactionData.length);
    }

    if (attemptGasEstimation) {
      let estimatedGas = 0;

      const dysfunctionalGasEstimation = this.getDysfunctionalChain();

      // NOTE: if option 1 is used then option 2 should be commented out and vice versa

      // Option 1: Manual Gas Specification(NOTE: 1m gas is sufficient for most common txs, however not all so adjust accordingly)
      // safeTransaction.data.safeTxGas = "1000000";

      // Option 2: Use Gas Estimation(from eth_estimateGas)
      estimatedGas = await this.estimateGas(safeTransactionData, safeTransactionLocalClone);
      safeTransaction.data.safeTxGas = dysfunctionalGasEstimation ? "0" : estimatedGas.toString();
    }

    return safeTransaction;
  }

  async createEnableModuleTx(module: string): Promise<SafeTransaction> {
    const safe = this.getInitializedSafe();
    return safe.createEnableModuleTx(module);
  }

  async createDisableModuleTx(module: string): Promise<SafeTransaction> {
    const safe = this.getInitializedSafe();
    return safe.createDisableModuleTx(module);
  }

  async createChangeThresholdTx(newThreshold: number): Promise<SafeTransaction> {
    const safe = this.getInitializedSafe();
    return safe.createChangeThresholdTx(newThreshold);
  }

  async createAddOwnerTx(newOwner: string): Promise<SafeTransaction> {
    const safe = this.getInitializedSafe();
    // the safe sdk seems to default to update the threshold to 1, but we want to keep the threshold the same
    const currentThreshold = await this.getSafeThreshold();
    return safe.createAddOwnerTx({ ownerAddress: newOwner, threshold: currentThreshold });
  }

  async createRemoveOwnerTx(ownerToRemove: string): Promise<SafeTransaction> {
    const safe = this.getInitializedSafe();
    // the safe sdk seems to default to update the threshold to 1, but we want to keep the threshold the same
    const currentThreshold = await this.getSafeThreshold();
    return safe.createRemoveOwnerTx({ ownerAddress: ownerToRemove, threshold: currentThreshold });
  }

  async getSafeThreshold(): Promise<number> {
    const safe = this.getInitializedSafe();
    return safe.getThreshold();
  }

  async isOwner(ownerToCheck: string): Promise<boolean> {
    const safe = this.getInitializedSafe();
    return safe.isOwner(ownerToCheck);
  }

  async isModuleEnabled(module: string): Promise<boolean> {
    const safe = this.getInitializedSafe();
    return safe.isModuleEnabled(module);
  }

  // seems like it only returns the top 10
  // also seems like createDisableModuleTx uses the same 10 modules limit
  // so attempting to disable an enabled module in this 10 limit fails with module disabled
  // since the enabled module doesn't exist in the 10 module array
  async getModules(): Promise<string[]> {
    const safe = this.getInitializedSafe();
    return safe.getModules();
  }

  async signTransaction(safeTransaction: SafeTransaction, fallback?: Signer): Promise<{
    safeTxHash: string,
    safeSignature: SafeSignature
  }> {
    const safe = this.getInitializedSafe();
    const safeTxHash = await safe.getTransactionHash(safeTransaction);

          // Check if hardware wallet should be used
      const useHardwareWallet = process.env.HARDWARE_MODE === 'true';

      if (useHardwareWallet) {
        console.log("Using hardware wallet for transaction signing...");

        const webInterface = HardwareWalletWebInterface.getInstance();
        await webInterface.start();
        await webInterface.openChrome();

        const chainId = await this.ethAdapter.getChainId();

        const { signature, address } = await webInterface.signSafeTransaction(
          this.safeAddress,
          chainId,
          safeTransaction.data
        );

        const signerAddress = ethers.utils.getAddress(address);
        console.log(`Using hardware wallet address: ${signerAddress}`);

        const isSignerOwner = await safe.isOwner(signerAddress);
        if (!isSignerOwner) {
          console.warn(yellow(`WARNING: ${signerAddress} is not listed as a Safe owner. The signature will be attached, but proposal/submission may fail.`));
        }

        // Create a proper signature object for the hardware wallet using EthSafeSignature
        const hardwareWalletSafeSignature = new EthSafeSignature(signerAddress, signature);

      console.log(blue('Hardware wallet signature:'), {
        safeSignature: hardwareWalletSafeSignature,
        safe: this.safeAddress,
        safeTxHash,
        data: safeTransaction.data,
      });

      safeTransaction.addSignature(hardwareWalletSafeSignature);

      return {
        safeTxHash,
        safeSignature: hardwareWalletSafeSignature,
      };
    }

    const safeSignature = await safe.signTransactionHash(safeTxHash);
    const signerAddress = await this.signer.getAddress();
    const isSignerOwner = await safe.isOwner(signerAddress);
    if (!isSignerOwner) {
      console.warn(red("NOTE: Safe signer is NOT owner, please use a different signer if this was unintentional"));

      if (fallback) {

        console.log(yellow("Using fallback signer"));

        const fallbackSafe = new SafeManager(fallback);
        await fallbackSafe.initializeSafe(this.safeAddress);

        const fallbackSafeInstance = fallbackSafe.getInitializedSafe();

        const fallbackSafeSignature = await fallbackSafeInstance.signTransactionHash(safeTxHash);

        safeTransaction.addSignature(fallbackSafeSignature);

        console.log({
          safeSignature: fallbackSafeSignature,
          safe: this.safeAddress,
          safeTxHash,
          data: safeTransaction.data,
        });

        return {
          safeTxHash,
          safeSignature: fallbackSafeSignature,
        }
      }
    }

    console.log({
      safeSignature,
      safe: this.safeAddress,
      safeTxHash,
      data: safeTransaction.data,
    });

    safeTransaction.addSignature(safeSignature);

    return {
      safeTxHash,
      safeSignature: safeSignature,
    }
  }

  async executeTransaction(safeTransaction: SafeTransaction, safeSignature: SafeSignature, executor?: Signer): Promise<string | undefined> {

    let safe = this.getInitializedSafe();
    const safeAddress = this.safeAddress;

    this.getDysfunctionalChain();

    let effectiveExecutor: Signer = this.signer;
    if (executor) {
      effectiveExecutor = executor;

      const ethAdapter = new EthersAdapter({
        ethers,
        signerOrProvider: executor,
      });

      safe = await Safe.create({
        ethAdapter,
        safeAddress,
        contractNetworks
      });
    }

    // TODO: generalise to support multiple signatures
    // currently will only work if threshold is 1
    safeTransaction.addSignature(safeSignature);

    const isTxExecutable = await safe.isValidTransaction(safeTransaction);

    const gasPrice = await effectiveExecutor.getGasPrice();
    const executorBalance = await effectiveExecutor.getBalance();

    let maxGasExecutorCanPayFor: BigNumber | undefined = undefined;

    // gas = native / (native/gas)
    if (gasPrice.gt(0)) {
      const maxGasExecutorPayFor = executorBalance.div(gasPrice);

      maxGasExecutorCanPayFor = maxGasExecutorPayFor;

      if (maxGasExecutorPayFor.lt(50_000) || BigNumber.from(safeTransaction.data.safeTxGas).gt(maxGasExecutorPayFor)) {
        throw new Error(`maxGasExecutorPayFor(${maxGasExecutorPayFor}) is insufficient(${safeTransaction.data.safeTxGas})`)
      }
    }

    const overestimatedGasPrice = multiply(gasPrice, 1.1); // TODO: make configurable

    console.log({
      maxGasExecutorCanPayFor,
      gasPrice,
      overestimatedGasPrice,
      isTxExecutable
    });

    if (isTxExecutable) {
      const txResponse = await safe.executeTransaction(safeTransaction, {
        gasPrice: overestimatedGasPrice.toString(),
        // gasLimit: 1_000_000, // to force execute specify the gasLimit
      });
      const contractReceipt = await txResponse.transactionResponse?.wait();
      const transactionHash = contractReceipt?.transactionHash;
      console.log(green(`SafeTx Executed; txHash: ${transactionHash}`));
      // - - - decode and log events - - -
      const logs = contractReceipt?.logs!;
      const decodedLogs = await EventDecoder.decodeLogs(logs);
      console.log(`\n - - - - Safe Tx LOGS:`);
      console.log(decodedLogs);
      return transactionHash;
    } else {
      console.log("Transaction invalid. Transaction was not executed.");
      if (!isNetworkHardhat()) {
        const currentThreshold = await safe.getThreshold();
        console.log(red(`SafeTx might have been invalid due to insufficient sigs OR maybe a nonce issue??, if so request other owners to sign, currentThreshold: ${currentThreshold}`));
        await sleep(this.sleepAfterInvalidTx);
      }
    }
  }

  async proposeTransaction(
    safeTransactionData: SafeTransaction,
    safeSignature: SafeSignature,
  ): Promise<void> {

    let safe = this.getInitializedSafe();

    if (!this.safeService) {
      console.warn("Cannot propose tx since there is no Gnosis Safe transaction service for this chain");
      return;
    } else {
      console.log("proposed to:", blue(SAFE_TRANSACTION_SERVICES[this.chainId!]!))
    }

    const safeTxHash = await safe.getTransactionHash(safeTransactionData);

    if (isNetworkHardhat()) {
      console.log("On a local hardhat network, won't attempt to propose to the Safe Transaction Service backend");
      return;
    }
    // const senderAddress = await this.signer.getAddress();

    // NOTE: if it fails with "Error: Checksum address validation failed" ensure that the safeAddress is properly capitalized
    await this.safeService.proposeTransaction({
      safeAddress: ethers.utils.getAddress(this.safeAddress!),
      safeTransactionData: safeTransactionData.data,
      safeTxHash,
      senderAddress: safeSignature.signer, // NOTE: since we could've signed with a fallback signer we do not use senderAddress above
      senderSignature: safeSignature.data,
    });

    console.log(green("proposed to tx service"));
  }

  async getContractVersion() {
    let safe = this.getInitializedSafe();
    return safe.getContractVersion()
  }
}

// Usage example:
// const safe = new SafeManager(signer);
// await safe.initializeSafe(safeAddress);
// const safeTransactionData: SafeTransactionDataPartial = {
//   to: "<0xTO>", // account to call "data" on
//   value: "0",
//   data: "0x",
//   operation: OperationType.Call,
// };
// const safeTx = await safe.createSafeTransaction(safeTransactionData);
// const {safeSignature} = await safe.signTransaction(safeTx);
// await safe.proposeTransaction(safeTx, safeSignature);
