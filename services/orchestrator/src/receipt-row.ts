import type { Hex, ReceiptBody } from "@shards256/types";

export interface ReceiptBodyRow {
  job_id: Hex;
  pool_id: Hex;
  operator: Hex;
  input_hash: Hex;
  output_hash: Hex;
  attestation_digest: Hex;
  gpu_seconds: string;
  started_at: string;
  finished_at: string;
}

/** Chain and contract that every receipt names. */
export interface ReceiptDomain {
  chainId: number;
  jobMarket: Hex;
}

/** The body exactly as the node signed it. */
export const receiptBody = (row: ReceiptBodyRow, { chainId, jobMarket }: ReceiptDomain): ReceiptBody => ({
  chainId,
  jobMarket,
  jobId: row.job_id,
  poolId: row.pool_id,
  operator: row.operator,
  inputHash: row.input_hash,
  outputHash: row.output_hash,
  attestationDigest: row.attestation_digest,
  gpuSeconds: Number(row.gpu_seconds),
  startedAt: Number(row.started_at),
  finishedAt: Number(row.finished_at),
});
