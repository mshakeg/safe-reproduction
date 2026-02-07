import { ethers } from "hardhat";
import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/signers";
import { MetaTransactionData, OperationType, SafeSignature, SafeTransaction } from "@safe-global/safe-core-sdk-types";

import { SupportedChainId } from "../shared/chains";

import { getActiveChainId, getBlockConfirmations } from "../shared/utils";

import { SafeManager } from "../shared/safe/utils";

import { IHRC__factory } from "../../../types"
import { getProjectSigners } from "../shared/signers";

describe("Associate Gnosis Safe Contract with HTS Token", async function () {

  const chainId: SupportedChainId = getActiveChainId();

  const blockConfirmations = getBlockConfirmations(chainId);

  const requisiteData: {
    SAFE: string,
    HTS_TOKEN_ADDRESSES: Array<string>,
  } = {
    SAFE: "",
    HTS_TOKEN_ADDRESSES: [
      "0x00000000000000000000000000000000000b2aD5"
    ]
  };

  let deployer: SignerWithAddress, governor: SignerWithAddress;

  before(async () => {

    console.log(`- - - - - CHAIN = ${chainId} - - - - -`);

    const signers = await getProjectSigners();
    ({deployer, governor} = signers);

    if (!requisiteData.SAFE) {
      throw new Error("SAFE is not defined");
    }

    const HTS_TOKEN_ADDRESSES = requisiteData.HTS_TOKEN_ADDRESSES;

    if (!HTS_TOKEN_ADDRESSES || HTS_TOKEN_ADDRESSES.length === 0) {
      throw new Error("HTS_TOKEN_ADDRESSES is not defined");
    }

    for (const htsTokenAddress of HTS_TOKEN_ADDRESSES) {

      if (!htsTokenAddress) {
        throw new Error("htsTokenAddress is not defined");
      }
    }

  });

  after(async () => {
    console.log("requisiteData:", requisiteData);
  });

  let shouldSkip = false;
  beforeEach(function() {
    if (shouldSkip) {
      this.skip();
    }
  });

  afterEach(function() {
    if (this.currentTest?.state === 'failed') {
      shouldSkip = true;
    }
  });

  // it("should distribute fees", async () => {

  //   const mtfsAddress = "0xd5e3bdaa9f6202a52157cfd6156e07a859cd2f93";
  //   const mtfs = IMultiTokenFeeSplitterMinimal__factory.connect(mtfsAddress, deployer)
  //   const page = 0;
  //   const pageSize = 10;
  //   const distributeFeesTx = await mtfs.distributeFees(page, pageSize);
  //   console.log("tx(distributeFees):", distributeFeesTx.hash);
  //   const distributeFeesRc = await distributeFeesTx.wait();
  // })

  it("should IHRC(token)associate() for gnosis safe", async () => {

    const HTS_TOKEN_ADDRESSES = requisiteData.HTS_TOKEN_ADDRESSES!;

    const safeManager = new SafeManager(governor);
    await safeManager.initializeSafe(requisiteData.SAFE!);

    const allTxs: MetaTransactionData[] = [];
    let fullSafeTxs: SafeTransaction;
    let safeSignature: SafeSignature;

    for (const htsTokenAddress of HTS_TOKEN_ADDRESSES) {

      console.log(`- - IHRC(${htsTokenAddress}).associate() - -`);

      const htsToken = IHRC__factory.connect(htsTokenAddress, ethers.provider);

      // const isAssociated = await htsToken.isAssociated({
      //   from: requisiteData.SAFE!,
      // });

      // if (isAssociated) {
      //   console.log(`skip since already associated: ${htsTokenAddress}`);
      //   continue;
      // }

      const associateEncodedCall = htsToken.interface.encodeFunctionData("associate");
      allTxs.push({
        to: htsTokenAddress,
        value: "0",
        data: associateEncodedCall,
        operation: OperationType.Call,
      });
    }

    fullSafeTxs = await safeManager.createSafeTransaction(allTxs);
    safeSignature = (await safeManager.signTransaction(fullSafeTxs)).safeSignature;
    await safeManager.proposeTransaction(fullSafeTxs, safeSignature);
    await safeManager.executeTransaction(fullSafeTxs, safeSignature, deployer);

  });

});
