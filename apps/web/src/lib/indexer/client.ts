import { networkConfig } from "@/config/network";
import type { JobStatus, OperatorStatus, PayloadManifest, PoolDetail, PoolSummary, Position, ProtocolConfig, Receipt } from "@shards256/types";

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

/** Uploads an encrypted job payload with its manifest. The API only ever receives ciphertext. */
async function uploadPayload(ciphertext: Blob, manifest: PayloadManifest): Promise<IndexerResult<{ uri: string }>> {
  const body = new FormData();
  body.append("manifest", JSON.stringify(manifest));
  body.append("ciphertext", ciphertext);
  try {
    const response = await fetch(`${networkConfig.apiUrl}/uploads`, { method: "POST", body });
    return response.ok ? { status: "ok", data: (await response.json()) as { uri: string } } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export const indexer = {
  uploadPayload,
  config: () => read<ProtocolConfig>("/config"),
  pools: () => read<PoolSummary[]>("/pools"),
  pool: (id: string) => read<PoolDetail>(`/pools/${segment(id)}`),
  job: (jobId: string) => read<JobStatus>(`/jobs/${segment(jobId)}`),
  receipt: (jobId: string) => read<Receipt>(`/receipts/${segment(jobId)}`),
  positions: (address: string) => read<Position[]>(`/positions/${segment(address)}`),
  operator: (address: string) => read<OperatorStatus>(`/operators/${segment(address)}`),
};
