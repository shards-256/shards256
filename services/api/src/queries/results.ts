import { sha256Hex } from "@shards256/crypto";
import type { Transaction } from "@shards256/db";
import type { Hex, InputBinding, PayloadManifest } from "@shards256/types";
import { RequestError } from "../http.ts";
import { requireOpenJob } from "./nodes.ts";

/** A node needs a new manifest only when it runs the job again. */
const MAX_RESULTS_PER_JOB = 5;
/** Longer than a signed upload URL works, so a deleted file cannot come back. */
const KEEP_WITHOUT_RECEIPT = "24 hours";
const DELETE_BATCH = 100;

interface JobInput {
  manifestHash: Hex;
  manifest: PayloadManifest;
}

/** Input of an open job of the operator. */
export async function readJobInput(sql: Transaction, operator: string, jobId: string): Promise<JobInput> {
  const job = await requireOpenJob(sql, operator, jobId);
  const [row] = await sql<{ manifest: PayloadManifest }[]>`
    select manifest from uploads where manifest_hash = ${job.payload_hash} and verified_at is not null`;
  if (!row) throw new RequestError(409, "The client has not uploaded the input of this job");
  return { manifestHash: job.payload_hash, manifest: row.manifest };
}

/** Records a result before its file arrives. Asking again for the same file is allowed. */
export async function createResult(
  sql: Transaction,
  result: { manifestHash: Hex; jobId: Hex; operator: Hex; manifest: PayloadManifest },
): Promise<void> {
  const { manifestHash, jobId, operator, manifest } = result;
  const { resultPublicKey } = (await readJobInput(sql, operator, jobId)).manifest.binding as InputBinding;
  if (manifest.recipientKeyHash !== sha256Hex(resultPublicKey)) {
    throw new RequestError(400, "The result is not encrypted for the key of this client");
  }
  await sql`select pg_advisory_xact_lock(hashtextextended(${jobId}, 0))`;
  const [others] = await sql<{ count: number }[]>`
    select count(*)::integer as count from results where job_id = ${jobId} and manifest_hash <> ${manifestHash}`;
  if (others!.count >= MAX_RESULTS_PER_JOB) throw new RequestError(429, "This job has too many results already");
  await sql`
    insert into results (manifest_hash, job_id, operator, manifest)
    values (${manifestHash}, ${jobId}, ${operator}, ${sql.json({ ...manifest } as never)})
    on conflict do nothing`;
}

export async function readResult(
  sql: Transaction,
  result: { manifestHash: Hex; jobId: Hex; operator: Hex },
): Promise<{ manifest: PayloadManifest; verified: boolean } | null> {
  const [row] = await sql<{ manifest: PayloadManifest; verified: boolean }[]>`
    select manifest, verified_at is not null as verified from results
    where manifest_hash = ${result.manifestHash} and job_id = ${result.jobId} and operator = ${result.operator}`;
  return row ?? null;
}

export async function markResultVerified(sql: Transaction, manifestHash: Hex): Promise<void> {
  await sql`update results set verified_at = now() where manifest_hash = ${manifestHash} and verified_at is null`;
}

/** The result that the receipt of the job names. Null without a receipt, or when the orchestrator refused it. */
export async function readReceiptResult(sql: Transaction, jobId: string): Promise<{ manifestHash: Hex; manifest: PayloadManifest } | null> {
  const [row] = await sql<{ manifest_hash: Hex; manifest: PayloadManifest }[]>`
    select results.manifest_hash, results.manifest
    from receipts receipt
    join results on results.manifest_hash = receipt.output_hash and results.job_id = receipt.job_id
    where receipt.job_id = ${jobId} and receipt.rejection is null and results.verified_at is not null`;
  return row ? { manifestHash: row.manifest_hash, manifest: row.manifest } : null;
}

export async function listExpiredResults(sql: Transaction): Promise<Hex[]> {
  const rows = await sql<{ manifest_hash: Hex }[]>`
    select manifest_hash from results
    where created_at < now() - ${KEEP_WITHOUT_RECEIPT}::interval
      and not exists (select 1 from receipts where receipts.job_id = results.job_id and receipts.output_hash = results.manifest_hash)
    order by created_at limit ${DELETE_BATCH}`;
  return rows.map((row) => row.manifest_hash);
}

export async function deleteResults(sql: Transaction, manifestHashes: readonly Hex[]): Promise<void> {
  await sql`delete from results where manifest_hash in ${sql([...manifestHashes])}`;
}
