# SHARDS256 Contracts

Smart contracts deployed on **Robinhood Chain** for the SHARDS256 post-quantum DePIN GPU network.

## Commands

Install [Foundry](https://getfoundry.sh), then run `npm install` in the repository root.

```bash
npm --workspace=@shards256/contracts run build
npm --workspace=@shards256/contracts run test
npm --workspace=@shards256/contracts run fixtures   # only after a change to a hash format
```

`build` also writes the ABIs to `packages/contracts-sdk`.

## Deployment

```bash
npm --workspace=@shards256/contracts run deploy:testnet                  # simulates, sends nothing
npm --workspace=@shards256/contracts run deploy:testnet -- --broadcast   # sends the transactions
```

`script/deploy.ts` lists every missing or inconsistent value and stops before Foundry starts. The addresses go to `deployments/<chain id>.json`. The deployer keeps no role, so its key is worthless afterwards. Besides `APP_ENV`, `CHAIN_ID` and `BITCOIN_NETWORK`, the env file needs:

- `DEPLOY_RPC_URL`
- `DEPLOYER_PRIVATE_KEY`
- `GOVERNANCE_MULTISIG_ADDRESS`
- `TIMELOCK_DELAY_SECONDS`
- `GUARDIAN_ADDRESS`
- `TREASURY_ADDRESS`
- `ARBITER_ADDRESS`
- `SLASHER_ADDRESS`
- `OPERATOR_APPROVER_ADDRESS`
- `POOL_ACTIVATOR_ADDRESS`
- `RESERVE_ATTESTOR_ADDRESS`
- `BRIDGE_ATTESTOR_ADDRESS`
- `WETH_ADDRESS`
- `STAKING_MINIMUM_WEI`
- `STAKING_UNBONDING_SECONDS`
- `STAKING_CONTEST_SECONDS`
- `STAKING_RESOLUTION_SECONDS`
- `JOB_MINIMUM_PAYMENT_WEI`
- `JOB_EXECUTION_SECONDS`
- `JOB_SETTLEMENT_SECONDS`
- `JOB_DISPUTE_SECONDS`
- `JOB_RESOLUTION_SECONDS`
- `EPOCH_CHALLENGE_SECONDS`
- `EPOCH_ECDSA_SIGNER_ADDRESS`
- `EPOCH_MLDSA_PUBLIC_KEY`
- `REVENUE_OPERATOR_BPS`
- `REVENUE_HOLDER_BPS`
- `REVENUE_TREASURY_BPS`
- `RESERVE_CHECKPOINT_LIFETIME_SECONDS`
- `BRIDGE_WITHDRAWAL_DELAY_SECONDS`
- `POOL_RUNE_SUPPLY_UNITS`
- `POOL_RUNE_DIVISIBILITY`
- `POOL_VIRTUAL_WETH_WEI`
- `POOL_VIRTUAL_RUNE_UNITS`
- `POOL_FEE_BPS`
- `POOL_MAXIMUM_CURVE_WETH_WEI`
- `POOL_BRIDGE_WITHDRAWAL_LIMIT_UNITS`
- `POOL_BRIDGE_DAILY_LIMIT_UNITS`
- `POOL_TEMPLATES`

Amounts are in wei or in the smallest Rune unit, shares in basis points. `script/Deploy.s.sol` shows which contract uses which value.

## Approving an operator

An operator sends the file that `register-info` wrote (see `services/node-agent/src/keys.ts`). `npm run approve:testnet -- <file>` checks its signatures and prints the call; `--broadcast` sends it with `OPERATOR_APPROVER_PRIVATE_KEY`. The script cannot judge a TEE report, so review that first.

## Governance

- `src/governance/ProtocolTimelock.sol` administers every contract and owns every proxy. The multisig proposes, cancels and executes; nothing skips the delay.
- `src/governance/Governed.sol` is the base of every upgradeable contract. The guardian pauses at once; only the timelock unpauses.

## Modules

- `src/OperatorRegistry.sol` (ready): the approver reviews a node's attestation offchain, then approves that exact key set with `approveKeySet(operator, hashKeySet(...))`. Registration and every key rotation consume one approval. `keysAt(operator, timestamp)` returns the keys in force at a past time.
- `src/libraries/Sha256Merkle.sol` (ready): receipt proofs, identical to `packages/crypto/src/merkle.ts`.
- `src/OperatorStaking.sol` (ready): ETH stake with an unbonding period. A slash can be contested, then decided by the arbiter. An undecided case is dismissed.
- `src/JobMarket.sol` (ready): escrow in ETH. A job is settled with a receipt proof from a final epoch and released after the dispute period. Without a receipt the client is refunded. Contracts cannot start by themselves, so a keeper calls `refundJob` and `releaseJob`; anyone else can too.
- `src/PQEpochVerifier.sol` (ready): accepts epochs in order, each with an ML-DSA-44 and an ECDSA signature. The guardian can cancel an epoch during its challenge period.
- `src/RevenueSplitter.sol` (ready): operator, holder and treasury shares. Holder allocations are cumulative, so one claim pays all earlier epochs.
- `src/PoolFactory.sol` (ready): `createPool` records a request with fixed terms; `activatePool` opens the curve once the etched Rune's whole supply is attested in custody. There is no creator allocation.
- `src/BondingCurve.sol` (ready): constant-product curve in WETH with virtual reserves. Every trade checks the backing. There is no DEX migration.
- `src/WrappedRune.sol`, `src/RuneReserveRegistry.sol`, `src/BitcoinBridgeGateway.sol` (ready): the Rune on Robinhood Chain, its attested Bitcoin reserve and the custodial bridge. The two attestors are trusted and must be different keys.
- `src/EthTradeRouter.sol` (ready): trades with ETH instead of WETH.
- `lib/ethdilithium/` (vendored): ML-DSA-44 verifier by ZKNOX. Experimental and not audited; see its README.

`JobMarket` and `RevenueSplitter` refer to each other, and so do `PoolFactory` and `BitcoinBridgeGateway`, so the deploy script must compute one proxy address of each pair in advance.

## Planned Modules

- `src/PrivacyPool.sol` — Phase 2 hash-based commitment / STARK-verified private pool actions
- `src/PQSmartAccount.sol` — Phase 2 ERC-4337 hybrid ECDSA + Falcon-512 / ML-DSA-44 smart account
