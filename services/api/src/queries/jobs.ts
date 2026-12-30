import type { ClientJobSummary, EscrowState, Hex, JobStage, JobStatus, Receipt, SignedReceipt } from "@shards256/types";
import type { Transaction } from "@shards256/db";

type JobEventKind = "declined" | "settled" | "disputed" | "dispute_refunded" | "dispute_released" | "released" | "refunded";

const ESCROW_AFTER: Record<JobEventKind, EscrowState> = {
  declined: "refundable",
  settled: "settled",
  disputed: "disputed",
  dispute_refunded: "refundable",
  dispute_released: "settled",
  released: "released",
  refunded: "refunded",
};

interface JobRow {
  id: Hex;
  pool_id: Hex;
  submit_tx: Hex;
  refundable_at: Date;
  last_event: JobEventKind | null;
  started: boolean;
  failed: boolean;
  receipt_signed: boolean;
  epoch: string | null;
  epoch_accepted: boolean;
  anchor: string | null;
}

function stageOf(row: JobRow, escrow: EscrowState): JobStage {
  if (row.failed || escrow === "refundable" || escrow === "refunded") return "failed";
  if (row.epoch_accepted) return row.anchor ? "anchored" : "epoch_settled";
  if (row.receipt_signed) return "receipt_signed";
  return row.started ? "running" : "escrowed";
}

export async function listClientJobs(sql: Transaction, address: string): Promise<ClientJobSummary[]> {
  const rows = await sql<
    (JobRow & { pool_name: string; rune_ticker: string; payment_wei: string; mined_at: Date })[]
  >`
    select jobs.id, jobs.pool_id, jobs.submit_tx, jobs.refundable_at, jobs.payment_wei,
      pools.name as pool_name, pools.rune_ticker, chain_blocks.mined_at,
      latest.kind as last_event,
      execution.job_id is not null as started, execution.failed_at is not null or receipt.rejection is not null as failed,
      coalesce(receipt.mldsa_valid and receipt.ecdsa_valid and receipt.rejection is null, false) as receipt_signed,
      included.epoch, acceptance.epoch is not null as epoch_accepted, anchor.txid as anchor
    from jobs
    join pools on pools.id = jobs.pool_id
    join chain_blocks on chain_blocks.number = jobs.block_number
    left join lateral (
      select kind from job_events where job_id = jobs.id order by block_number desc, log_index desc limit 1
    ) latest on true
    left join job_events settlement on settlement.job_id = jobs.id and settlement.kind = 'settled'
    left join job_executions execution on execution.job_id = jobs.id
    left join receipts receipt on receipt.job_id = jobs.id
    cross join lateral (select coalesce(settlement.epoch, receipt.epoch) as epoch) included
    left join epoch_acceptances acceptance on acceptance.epoch = included.epoch
      and not exists (select 1 from epoch_cancellations cancelled where cancelled.epoch = acceptance.epoch)
    left join bitcoin_anchors anchor on anchor.epoch = acceptance.epoch and anchor.block_height is not null
    where jobs.client = ${address}
    order by jobs.block_number desc, jobs.id
    limit 50`;

  return rows.map((row) => {
    const escrow = row.last_event ? ESCROW_AFTER[row.last_event] : "held";
    return {
      jobId: row.id,
      poolId: row.pool_id,
      poolName: row.pool_name,
      runeTicker: row.rune_ticker,
      paymentWei: row.payment_wei,
      createdAt: row.mined_at.toISOString(),
      stage: stageOf(row, escrow),
      escrow,
      refundableAt: row.refundable_at.getTime() / 1000,
      submitTx: row.submit_tx,
      epoch: row.epoch === null ? null : Number(row.epoch),
      bitcoinAnchorTx: row.anchor,
    };
  });
}

export async function readJob(sql: Transaction, jobId: string): Promise<JobStatus | null> {
  const [row] = await sql<JobRow[]>`
    select jobs.id, jobs.pool_id, jobs.submit_tx, jobs.refundable_at, latest.kind as last_event,
      execution.job_id is not null as started, execution.failed_at is not null or receipt.rejection is not null as failed,
      coalesce(receipt.mldsa_valid and receipt.ecdsa_valid and receipt.rejection is null, false) as receipt_signed,
      included.epoch, acceptance.epoch is not null as epoch_accepted, anchor.txid as anchor
    from jobs
    left join lateral (
      select kind from job_events where job_id = jobs.id order by block_number desc, log_index desc limit 1
    ) latest on true
    left join job_events settlement on settlement.job_id = jobs.id and settlement.kind = 'settled'
    left join job_executions execution on execution.job_id = jobs.id
    left join receipts receipt on receipt.job_id = jobs.id
    -- The chain knows best. Before the settlement, the epoch the orchestrator put the receipt in.
    cross join lateral (select coalesce(settlement.epoch, receipt.epoch) as epoch) included
    left join epoch_acceptances acceptance on acceptance.epoch = included.epoch
      and not exists (select 1 from epoch_cancellations cancelled where cancelled.epoch = acceptance.epoch)
    left join bitcoin_anchors anchor on anchor.epoch = acceptance.epoch and anchor.block_height is not null
    where jobs.id = ${jobId}`;
  if (!row) return null;
  const escrow = row.last_event ? ESCROW_AFTER[row.last_event] : "held";
  return {
    jobId: row.id,
    poolId: row.pool_id,
    stage: stageOf(row, escrow),
    escrow,
    refundableAt: row.refundable_at.getTime() / 1000,
    submitTx: row.submit_tx,
    epoch: row.epoch === null ? null : Number(row.epoch),
    bitcoinAnchorTx: row.anchor,
  };
}

interface ReceiptRow {
  job_id: Hex;
  pool_id: Hex;
  operator: Hex;
  input_hash: Hex;
  output_hash: Hex;
  attestation_digest: Hex;
  gpu_seconds: string;
  started_at: string;
  finished_at: string;
  mldsa_signature: Hex;
  ecdsa_signature: Hex;
  mldsa_public_key: Hex;
  epoch: string | null;
  leaf_index: number | null;
  leaf_count: number | null;
  siblings: Hex[] | null;
  receipt_root: Hex | null;
  accepted_tx: Hex | null;
  anchor: string | null;
}

const epochOf = ({ epoch, leaf_index, leaf_count, siblings }: ReceiptRow): SignedReceipt["epoch"] =>
  epoch !== null && leaf_index !== null && leaf_count !== null && siblings !== null
    ? { number: Number(epoch), proof: { leafIndex: leaf_index, leafCount: leaf_count, siblings } }
    : null;

export async function readReceipt(sql: Transaction, jobId: string, domain: { chainId: number; jobMarket: Hex }): Promise<Receipt | null> {
  const [row] = await sql<ReceiptRow[]>`
    select receipt.job_id, receipt.pool_id, receipt.operator, receipt.input_hash, receipt.output_hash,
      receipt.attestation_digest, receipt.gpu_seconds, receipt.started_at, receipt.finished_at,
      receipt.mldsa_signature, receipt.ecdsa_signature, node_key.public_key as mldsa_public_key,
      receipt.epoch, receipt.leaf_index, receipt.leaf_count, receipt.siblings,
      acceptance.receipt_root, acceptance.accepted_tx, anchor.txid as anchor
    from receipts receipt
    join node_public_keys node_key on node_key.key_hash = receipt.mldsa_key_hash
    left join epoch_acceptances acceptance on acceptance.epoch = receipt.epoch
      and not exists (select 1 from epoch_cancellations cancelled where cancelled.epoch = acceptance.epoch)
    left join bitcoin_anchors anchor on anchor.epoch = acceptance.epoch and anchor.block_height is not null
    where receipt.job_id = ${jobId}`;
  if (!row) return null;

  const signed: SignedReceipt = {
    body: {
      ...domain,
      jobId: row.job_id,
      poolId: row.pool_id,
      operator: row.operator,
      inputHash: row.input_hash,
      outputHash: row.output_hash,
      attestationDigest: row.attestation_digest,
      gpuSeconds: Number(row.gpu_seconds),
      startedAt: Number(row.started_at),
      finishedAt: Number(row.finished_at),
    },
    signature: { mldsa: row.mldsa_signature, ecdsa: row.ecdsa_signature },
    mldsaPublicKey: row.mldsa_public_key,
    epoch: epochOf(row),
    bitcoinAnchorTx: row.anchor,
  };
  return {
    signed,
    epochRoot: row.receipt_root,
    settlementTx: row.accepted_tx,
  };
}

/** Epochs whose root is in a Bitcoin transaction with enough confirmations. */
export async function countAnchoredEpochs(sql: Transaction): Promise<number> {
  const [row] = await sql<{ count: number }[]>`select count(*)::integer as count from bitcoin_anchors where block_height is not null`;
  return row!.count;
}
