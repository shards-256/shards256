import { networkConfig } from "@/config/network";
import type { ClientJobSummary, JobStatus, OperatorStatus, PayloadDownload, PoolDetail, PoolSummary, Position, ProtocolConfig, Receipt, SlashCase } from "@shards256/types";

/**
 * Result of an API read. "unavailable" means the request failed, so pages can show one honest message instead of an empty list that looks like real data.
 */
export type IndexerResult<T> =
  | { status: "ok"; data: T }
  | { status: "not_found" }
  | { status: "unavailable" };

const HTTP_NOT_FOUND = 404;

async function read<T>(path: string): Promise<IndexerResult<T>> {
  try {
    const response = await fetch(`${networkConfig.apiUrl}${path}`, { cache: "no-store", headers: { accept: "application/json" } });
    if (response.status === HTTP_NOT_FOUND) return { status: "not_found" };
    if (!response.ok) return { status: "unavailable" };
    return { status: "ok", data: (await response.json()) as T };
  } catch {
    return { status: "unavailable" };
  }
}

const segment = (value: string) => encodeURIComponent(value.trim());

export const indexer = {
  config: () => read<ProtocolConfig>("/config"),
  pools: () => read<PoolSummary[]>("/pools"),
  pool: (id: string) => read<PoolDetail>(`/pools/${segment(id)}`),
  job: (jobId: string) => read<JobStatus>(`/jobs/${segment(jobId)}`),
  clientJobs: (address: string) => read<ClientJobSummary[]>(`/client-jobs/${segment(address)}`),
  result: (jobId: string) => read<PayloadDownload>(`/jobs/${segment(jobId)}/result`),
  receipt: (jobId: string) => read<Receipt>(`/receipts/${segment(jobId)}`),
  positions: (address: string) => read<Position[]>(`/positions/${segment(address)}`),
  operator: (address: string) => read<OperatorStatus>(`/operators/${segment(address)}`),
  slashes: (address: string) => read<SlashCase[]>(`/slashes/${segment(address)}`),
};
