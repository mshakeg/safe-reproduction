# Safe Hash Reproduction

Minimal reproduction repository for the "invalid safe tx hash" issue when using the Safe SDK to propose transactions to the Palmera gateway on Hedera.

## Issue Description

When proposing transactions to a Hedera Safe using the Safe SDK via the Palmera gateway, the Palmera UI shows "invalid safe tx hash" when attempting to sign the proposed transaction.

## Environment

- Chain: Hedera Mainnet (Chain ID: 295)
- Safe Transaction Service: Palmera Gateway (`https://prod.hedera-mainnet-client-gateway.keypersafe.xyz/v1/chains/295`)
- Safe SDK: `@safe-global/protocol-kit ^1.2.0`
- Ethers: `^5.7.2`

## Setup

1. Install dependencies:
   ```bash
   pnpm install
   ```

2. Set up private keys:
   ```bash
   npx hardhat vars set DEPLOYER_PK
   npx hardhat vars set GOVERNOR1_PK
   ```

3. Create `.env` file with:
   ```
   INFURA_API_KEY=your_infura_key
   ```

4. Update the test file (`test/ichi-v1/hedera/associate-safe.spec.ts`) with your:
   - Safe address in `requisiteData.SAFE`
   - HTS token addresses in `requisiteData.HTS_TOKEN_ADDRESSES`

## Running the Reproduction

```bash
CHAIN_ID=295 pnpm hh:safe:associate
```

## Reproduction Script

The main reproduction script is located at:
`test/ichi-v1/hedera/associate-safe.spec.ts`

This script:
1. Initializes a SafeManager with the Safe SDK
2. Creates a transaction to associate HTS tokens with the Safe
3. Signs and proposes the transaction to the Palmera gateway

## Expected vs Actual Behavior

**Expected:** The transaction should be proposable and signable in the Palmera UI.

**Actual:** The Palmera UI shows "invalid safe tx hash" when attempting to sign.

## Related

- Palmera Gateway: https://prod.hedera-mainnet-client-gateway.keypersafe.xyz
- Safe SDK: https://github.com/safe-global/safe-core-sdk
