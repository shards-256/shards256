/** Turns contract events into rows. Nothing here reads a database or the network. */
import {
  bondingCurveAbi,
  jobMarketAbi,
  operatorRegistryAbi,
  operatorStakingAbi,
  poolFactoryAbi,
  pqEpochVerifierAbi,
  revenueSplitterAbi,
  wrappedRuneAbi,
} from "@shards256/contracts-sdk";
import { hexToString, parseEventLogs, trim, type Address, type Hex, type Log } from "viem";

/** Insert order. A table comes after the tables its rows refer to. */
export const PROJECTION_TABLES = [
  "operators",
  "node_keys",
  "operator_suspensions",
  "stake_events",
  "pools",
  "pool_cancellations",
  "pool_activations",
  "trades",
  "rune_transfers",
  "jobs",
  "job_events",
  "revenue_distributions",
  "epoch_acceptances",
  "epoch_cancellations",
  "claims",
] as const;

export type ProjectionTable = (typeof PROJECTION_TABLES)[number];
export type Row = Readonly<Record<string, string | number | boolean | Date | null>>;
export type Projection = Record<ProjectionTable, Row[]>;
export type MinedLog = Log<bigint, number, false>;

export interface CoreContracts {
  operatorRegistry: Address;
  operatorStaking: Address;
  poolFactory: Address;
  jobMarket: Address;
  epochVerifier: Address;
  revenueSplitter: Address;
}

export interface PoolContracts {
  poolId: Hex;
  curve: Address;
  rune: Address;
}

/** Postgres text cannot hold NUL. Anyone can put one into an onchain string, and it must not stop the indexer. */
const text = (value: string): string => value.replaceAll("\0", "\uFFFD");
const address = (value: Address): string => value.toLowerCase();
const time = (seconds: bigint): Date => new Date(Number(seconds) * 1000);
const templateName = (value: Hex): string => text(hexToString(trim(value, { dir: "right" })));

const position = (log: MinedLog) => ({ tx_hash: log.transactionHash, log_index: log.logIndex, block_number: Number(log.blockNumber) });
const block = (log: MinedLog) => Number(log.blockNumber);

const from = (logs: readonly MinedLog[], contract: Address): MinedLog[] =>
  logs.filter((log) => address(log.address) === address(contract));

/** Curve and Rune of every pool activated in these logs. */
export const findActivatedPools = (logs: readonly MinedLog[], poolFactory: Address): PoolContracts[] =>
  parseEventLogs({ abi: poolFactoryAbi, eventName: "PoolActivated", logs: from(logs, poolFactory) }).map(({ args }) => ({
    poolId: args.poolId,
    curve: args.curve,
    rune: args.rune,
  }));

/** @param logs Mined logs of the core contracts and of the given pools. */
export function project(logs: readonly MinedLog[], core: CoreContracts, pools: readonly PoolContracts[]): Projection {
  const rows = Object.fromEntries(PROJECTION_TABLES.map((table) => [table, []])) as unknown as Projection;

  for (const log of parseEventLogs({ abi: operatorRegistryAbi, logs: from(logs, core.operatorRegistry) })) {
    switch (log.eventName) {
      case "OperatorRegistered":
        rows.operators.push({
          address: address(log.args.operator),
          gpu_specs: text(log.args.gpuSpecs),
          region: text(log.args.region),
          registered_tx: log.transactionHash,
          block_number: block(log),
        });
        break;
      case "NodeKeysSet":
        rows.node_keys.push({
          ...position(log),
          operator: address(log.args.operator),
          ecdsa_address: address(log.args.ecdsaAddress),
          mldsa_key_hash: log.args.mldsaKeyHash,
          mlkem_key_hash: log.args.mlkemKeyHash,
          attestation_hash: log.args.attestationHash,
        });
        break;
      case "OperatorSuspended":
      case "OperatorReinstated":
        rows.operator_suspensions.push({
          ...position(log),
          operator: address(log.args.operator),
          suspended: log.eventName === "OperatorSuspended",
        });
        break;
    }
  }

  const stakeKinds = { Deposited: "deposit", WithdrawalRequested: "withdrawal_request", Withdrawn: "withdrawal", Slashed: "slash" } as const;
  for (const log of parseEventLogs({
    abi: operatorStakingAbi,
    eventName: ["Deposited", "WithdrawalRequested", "Withdrawn", "Slashed"],
    logs: from(logs, core.operatorStaking),
  })) {
    rows.stake_events.push({
      ...position(log),
      operator: address(log.args.operator),
      kind: stakeKinds[log.eventName],
      amount_wei: log.args.amount.toString(),
    });
  }

  for (const log of parseEventLogs({ abi: poolFactoryAbi, logs: from(logs, core.poolFactory) })) {
    switch (log.eventName) {
      case "PoolRequested":
        rows.pools.push({
          id: log.args.poolId,
          operator: address(log.args.operator),
          name: text(log.args.name),
          rune_ticker: log.args.ticker,
          template: templateName(log.args.template),
          supply: log.args.terms.supply.toString(),
          virtual_wei: log.args.terms.virtualWeth.toString(),
          virtual_rune: log.args.terms.virtualRune.toString(),
          fee_bps: log.args.terms.feeBps,
          divisibility: log.args.terms.divisibility,
          created_tx: log.transactionHash,
          block_number: block(log),
        });
        break;
      case "PoolCancelled":
        rows.pool_cancellations.push({
          pool_id: log.args.poolId,
          reason_hash: log.args.reasonHash,
          cancelled_tx: log.transactionHash,
          block_number: block(log),
        });
        break;
      case "PoolActivated":
        rows.pool_activations.push({
          pool_id: log.args.poolId,
          rune_id: `${log.args.runeBlock}:${log.args.runeTransaction}`,
          curve_address: address(log.args.curve),
          token_address: address(log.args.rune),
          activated_tx: log.transactionHash,
          block_number: block(log),
        });
        break;
    }
  }

  const poolByCurve = new Map(pools.map((pool) => [address(pool.curve), pool.poolId]));
  const poolByRune = new Map(pools.map((pool) => [address(pool.rune), pool.poolId]));
  const poolLogs = logs.filter((log) => poolByCurve.has(address(log.address)) || poolByRune.has(address(log.address)));
  for (const log of parseEventLogs({ abi: bondingCurveAbi, eventName: "Trade", logs: poolLogs })) {
    const poolId = poolByCurve.get(address(log.address));
    if (!poolId) continue;
    rows.trades.push({
      ...position(log),
      pool_id: poolId,
      // The router trades for the user, so the recipient of a buy is the better name for the trader.
      trader: address(log.args.isBuy ? log.args.recipient : log.args.trader),
      side: log.args.isBuy ? "buy" : "sell",
      rune_amount: log.args.runeAmount.toString(),
      wei_amount: log.args.wethAmount.toString(),
      fee_wei: log.args.fee.toString(),
      reserve_wei: log.args.reserveWeth.toString(),
      reserve_rune: log.args.reserveRune.toString(),
    });
  }
  for (const log of parseEventLogs({ abi: wrappedRuneAbi, eventName: "Transfer", logs: poolLogs })) {
    const poolId = poolByRune.get(address(log.address));
    if (!poolId) continue;
    rows.rune_transfers.push({
      ...position(log),
      pool_id: poolId,
      sender: address(log.args.from),
      recipient: address(log.args.to),
      amount: log.args.value.toString(),
    });
  }

  const jobEvent = (log: MinedLog & { args: { jobId: Hex } }, kind: string, epoch: bigint | null = null) =>
    rows.job_events.push({ ...position(log), job_id: log.args.jobId, kind, epoch: epoch === null ? null : Number(epoch) });
  const jobLogs = parseEventLogs({ abi: jobMarketAbi, logs: from(logs, core.jobMarket) });
  for (const log of jobLogs) {
    switch (log.eventName) {
      case "JobSubmitted": {
        rows.jobs.push({
          id: log.args.jobId,
          pool_id: log.args.poolId,
          client: address(log.args.client),
          operator: address(log.args.operator),
          template: templateName(log.args.template),
          payload_hash: log.args.payloadHash,
          payload_uri: text(log.args.payloadUri),
          payment_wei: log.args.payment.toString(),
          deadline: time(log.args.deadline),
          refundable_at: time(log.args.refundableAt),
          submit_tx: log.transactionHash,
          block_number: block(log),
        });
        break;
      }
      case "JobDeclined":
        jobEvent(log, "declined");
        break;
      case "JobSettled":
        jobEvent(log, "settled", log.args.epoch);
        break;
      case "JobDisputed":
        jobEvent(log, "disputed");
        break;
      case "DisputeResolved":
        jobEvent(log, log.args.refunded ? "dispute_refunded" : "dispute_released");
        break;
      case "JobReleased":
        jobEvent(log, "released");
        break;
      case "JobRefunded":
        jobEvent(log, "refunded");
        break;
    }
  }

  for (const log of parseEventLogs({ abi: revenueSplitterAbi, logs: from(logs, core.revenueSplitter) })) {
    if (log.eventName === "RevenueDistributed") {
      rows.revenue_distributions.push({
        ...position(log),
        job_id: log.args.jobId,
        pool_id: log.args.poolId,
        operator: address(log.args.operator),
        operator_wei: log.args.operatorAmount.toString(),
        holder_wei: log.args.holderAmount.toString(),
        treasury_wei: log.args.treasuryAmount.toString(),
      });
    } else if (log.eventName === "RevenueClaimed") {
      rows.claims.push({
        ...position(log),
        pool_id: log.args.poolId,
        holder: address(log.args.holder),
        amount_wei: log.args.amount.toString(),
      });
    }
  }

  for (const log of parseEventLogs({ abi: pqEpochVerifierAbi, logs: from(logs, core.epochVerifier) })) {
    if (log.eventName === "EpochAccepted") {
      rows.epoch_acceptances.push({
        epoch: Number(log.args.epoch),
        receipt_root: log.args.receiptRoot,
        allocation_root: log.args.allocationRoot,
        closed_at: time(log.args.closedAt),
        final_at: time(log.args.finalAt),
        accepted_tx: log.transactionHash,
        block_number: block(log),
      });
    } else if (log.eventName === "EpochCancelled") {
      rows.epoch_cancellations.push({ epoch: Number(log.args.epoch), cancelled_tx: log.transactionHash, block_number: block(log) });
    }
  }

  return rows;
}
