import { networkConfig } from "@/config/network";
import type { JobStatus, OperatorStatus, PoolDetail, PoolSummary, Position, Receipt } from "./types";

/**
 * Result of an indexer read. "unavailable" covers both a missing indexer URL and a failed request,
 * so pages can show one honest message instead of an empty list that looks like real data.
 */
export type IndexerResult<T> =
  | { status: "ok"; data: T }
  | { status: "not_found" }
  | { status: "unavailable" };

const HTTP_NOT_FOUND = 404;

async function read<T>(path: string): Promise<IndexerResult<T>> {
  const baseUrl = networkConfig.apiUrl;
  if (!baseUrl) return { status: "unavailable" };

  try {
    const response = await fetch(`${baseUrl}${path}`, { cache: "no-store", headers: { accept: "application/json" } });
    if (response.status === HTTP_NOT_FOUND) return { status: "not_found" };
    if (!response.ok) return { status: "unavailable" };
    return { status: "ok", data: (await response.json()) as T };
  } catch {
    return { status: "unavailable" };
  }
}

const segment = (value: string) => encodeURIComponent(value.trim());

/** Uploads an encrypted job payload. The API only ever receives ciphertext. */
async function uploadPayload(body: FormData): Promise<IndexerResult<{ uri: string }>> {
  const baseUrl = networkConfig.apiUrl;
  if (!baseUrl) return { status: "unavailable" };
  try {
    const response = await fetch(`${baseUrl}/uploads`, { method: "POST", body });
    return response.ok ? { status: "ok", data: (await response.json()) as { uri: string } } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export const indexer = {
  uploadPayload,
  pools: () => read<PoolSummary[]>("/pools"),
  pool: (id: string) => read<PoolDetail>(`/pools/${segment(id)}`),
  job: (jobId: string) => read<JobStatus>(`/jobs/${segment(jobId)}`),
  receipt: (jobId: string) => read<Receipt>(`/receipts/${segment(jobId)}`),
  positions: (address: string) => read<Position[]>(`/positions/${segment(address)}`),
  operator: (address: string) => read<OperatorStatus>(`/operators/${segment(address)}`),
};
