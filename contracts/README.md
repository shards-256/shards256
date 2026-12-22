# SHARD256 Contracts

Smart contracts deployed on **Robinhood Chain** for the SHARD256 post-quantum DePIN GPU network.

## Planned Modules

- `src/OperatorRegistry.sol` — Whitelisted GPU operator registration, TEE attestation metadata, and SHA-256 hashes of ML-DSA-44 / ML-KEM-768 public keys
- `src/PoolFactory.sol` & `src/BondingCurve.sol` — GPU pool creation and Sats303-style bonding curve mechanics linked to Bitcoin Runes
- `src/JobMarket.sol` — Job submission, escrow, and settlement gated by epoch verification
- `src/PQEpochVerifier.sol` — Per-epoch ML-DSA signature verification over receipt Merkle roots (ZKNOX / EIP-8051-ready)
- `src/RevenueSplitter.sol` — Epoch revenue distribution between operators, Rune holders, and protocol treasury
- `src/PrivacyPool.sol` — Phase 2 hash-based commitment / STARK-verified private pool actions
- `src/PQSmartAccount.sol` — Phase 2 ERC-4337 hybrid ECDSA + Falcon-512 / ML-DSA-44 smart account
