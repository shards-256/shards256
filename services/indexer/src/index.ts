import type { JobStatus, OperatorStatus, PoolDetail, PoolSummary, Position, Receipt } from "@shard256/types";

export interface IndexerApiContract {
  listPools(): Promise<PoolSummary[]>;
  getPool(id: string): Promise<PoolDetail>;
  getJob(jobId: string): Promise<JobStatus>;
  getReceipt(jobId: string): Promise<Receipt>;
  getPositions(address: string): Promise<Position[]>;
  getOperator(address: string): Promise<OperatorStatus>;
}

export const INDEXER_ENDPOINTS = {
  pools: "/pools",
  poolDetail: "/pools/:id",
  jobs: "/jobs/:jobId",
  receipts: "/receipts/:jobId",
  positions: "/positions/:address",
  operators: "/operators/:address",
  uploads: "/uploads",
} as const;
