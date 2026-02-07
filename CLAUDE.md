# CLAUDE.md

This file provides guidance to Claude Code when working with this repository.

## Purpose

This is a minimal reproduction repository for a Hedera Safe SDK issue where proposed transactions show "invalid safe tx hash" in the Palmera UI.

## Common Commands

- `pnpm install` - Install dependencies
- `pnpm compile` - Compile contracts
- `CHAIN_ID=295 pnpm hh:safe:associate` - Run the reproduction script

## Key Files

- `test/ichi-v1/hedera/associate-safe.spec.ts` - Main reproduction script
- `test/ichi-v1/shared/safe/utils.ts` - SafeManager class that wraps the Safe SDK
- `test/ichi-v1/shared/safe/config.ts` - Safe transaction service URLs and contract configs

## Environment Setup

1. Set private keys: `npx hardhat vars set DEPLOYER_PK` and `npx hardhat vars set GOVERNOR1_PK`
2. Create `.env` with `INFURA_API_KEY=your_key`
