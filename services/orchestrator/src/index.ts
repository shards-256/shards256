import type { EpochRecord, Receipt } from "@shard256/types";

export interface EpochBatch {
  epoch: number;
  receipts: readonly Receipt[];
}

/**
 * Entrypoint stub for the epoch orchestrator (off-chain PQ signature verification,
 * Merkle root assembly, Robinhood Chain settlement, and Bitcoin OP_RETURN anchoring).
 */
export function summarizeEpochBatch(batch: EpochBatch): Pick<EpochRecord, "epoch" | "jobs"> {
  return {
    epoch: batch.epoch,
    jobs: batch.receipts.length,
  };
}
