# SHARDS256

**A post-quantum private GPU network for physical AI.**

SHARDS256 is a DePIN GPU network for physical AI workloads: robot simulation, synthetic data, VLA fine-tuning and inference. GPU pools launch as Bitcoin Runes, jobs settle on Robinhood Chain, and client data is sealed with post-quantum encryption before it leaves the browser.

[Testnet app](https://testnet.shards256.tech/apps) · [Documentation](https://testnet.shards256.tech/docs) · [X](https://x.com/shards256)

## Why post-quantum

Harvest now, decrypt later. Factory video, warehouse maps and robot models keep their value for years. Attackers can record encrypted traffic today and open it once quantum computers arrive. SHARDS256 encrypts job data so that a recording made today stays private later.

## How it works

1. **Pick a pool.** Each GPU pool is a Bitcoin Rune with its own bonding curve.
2. **Seal the job.** Your data is encrypted in the browser with a key that only you and the chosen node can open.
3. **Pay into escrow.** The payment is held onchain until the job is done.
4. **Run and prove.** The node runs the job, encrypts the result back to you and signs a receipt.
5. **Settle.** Receipts are verified onchain in batches. After the dispute window, the payment is shared between the operator, the Rune holders and the treasury.

## Who it is for

- **Clients** run physical AI jobs without exposing their data.
- **Operators** put GPUs to work, back them with a stake and earn from every job they complete. Proven misbehavior is slashed.
- **Holders** own a pool's Rune and earn a share of the jobs that pool executes.

## Cryptography

| Purpose | Algorithm | Standard |
| --- | --- | --- |
| Node signatures | ML-DSA-44 + ECDSA | FIPS 204 |
| Key exchange for job data | ML-KEM-768 + X25519 | FIPS 203 |
| Payload encryption | AES-256-GCM | FIPS 197, SP 800-38D |
| Hashes and commitments | SHA-256 | FIPS 180-4 |

These signatures and key exchanges are hybrid: a classical and a post-quantum algorithm run together, and the protection holds as long as either one does.

## Status

SHARDS256 is in development on Robinhood Chain testnet and Bitcoin signet. Mainnet is not live. Some features are still being completed, and testnet assets have no value.

Known limits:

- The onchain ML-DSA verifier has not been audited yet.
- Testnet accepts nodes without a trusted execution environment (TEE), so do not submit confidential data there.
- Governance keys are classical ECDSA.
- Runes move with your wallet's own classical keys. We call this post-quantum secured compute, not quantum-proof.

## License

[Apache License 2.0](LICENSE)
