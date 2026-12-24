import type { Transaction } from "@shards256/db";
import type { Hex, PayloadManifest } from "@shards256/types";
import { RequestError } from "../http.ts";

/** Uploads one wallet may have without a job. An older one is deleted, so its place is free again. */
const MAX_UPLOADS_WITHOUT_JOB = 10;
/** Longer than a signed upload URL works, so a deleted file cannot come back. */
const KEEP_WITHOUT_JOB = "24 hours";
const DELETE_BATCH = 100;

const withoutJob = (sql: Transaction) => sql`not exists (select 1 from jobs where jobs.payload_hash = uploads.manifest_hash)`;

/** Checks an input manifest against the pool it is for. The contract would refuse the job, or the node could not open the file. */
export async function requireOpenPool(sql: Transaction, pool: { poolId: string; template: string; recipientKeyHash: string }): Promise<void> {
  const [row] = await sql<{ template: string; mlkem_key_hash: Hex; suspended: boolean }[]>`
    select pools.template, node_key.mlkem_key_hash, coalesce(suspension.suspended, false) as suspended
    from pools
    join pool_activations activation on activation.pool_id = pools.id
    join lateral (
      select mlkem_key_hash from node_keys where operator = pools.operator order by block_number desc, log_index desc limit 1
    ) node_key on true
    left join lateral (
      select suspended from operator_suspensions where operator = pools.operator order by block_number desc, log_index desc limit 1
    ) suspension on true
    where pools.id = ${pool.poolId}`;
  if (!row || row.suspended) throw new RequestError(409, "This pool does not take jobs");
  if (row.template !== pool.template) throw new RequestError(409, `This pool only takes ${row.template} jobs`);
  if (row.mlkem_key_hash !== pool.recipientKeyHash) throw new RequestError(409, "The file is encrypted for a key this node does not use now");
}

/** Records an upload before its file arrives. Asking again for the same file is allowed. */
export async function createUpload(sql: Transaction, upload: { manifestHash: Hex; client: Hex; manifest: PayloadManifest }): Promise<void> {
  // One request per wallet at a time, so parallel ones cannot pass the limit together.
  await sql`select pg_advisory_xact_lock(hashtextextended(${upload.client}, 0))`;
  const [open] = await sql<{ count: number }[]>`
    select count(*)::integer as count from uploads
    where client = ${upload.client} and manifest_hash <> ${upload.manifestHash} and ${withoutJob(sql)}`;
  if (open!.count >= MAX_UPLOADS_WITHOUT_JOB) {
    throw new RequestError(429, "This wallet has too many uploads without a job. They are deleted after a day.");
  }
  await sql`
    insert into uploads (manifest_hash, client, manifest)
    values (${upload.manifestHash}, ${upload.client}, ${sql.json({ ...upload.manifest } as never)})
    on conflict do nothing`;
}

export async function readUpload(sql: Transaction, manifestHash: string): Promise<{ manifest: PayloadManifest; verified: boolean } | null> {
  const [row] = await sql<{ manifest: PayloadManifest; verified: boolean }[]>`
    select manifest, verified_at is not null as verified from uploads where manifest_hash = ${manifestHash}`;
  return row ?? null;
}

export async function markVerified(sql: Transaction, manifestHash: string): Promise<void> {
  await sql`update uploads set verified_at = now() where manifest_hash = ${manifestHash} and verified_at is null`;
}

export async function listExpiredUploads(sql: Transaction): Promise<Hex[]> {
  const rows = await sql<{ manifest_hash: Hex }[]>`
    select manifest_hash from uploads
    where created_at < now() - ${KEEP_WITHOUT_JOB}::interval and ${withoutJob(sql)}
    order by created_at limit ${DELETE_BATCH}`;
  return rows.map((row) => row.manifest_hash);
}

export async function deleteUploads(sql: Transaction, manifestHashes: readonly Hex[]): Promise<void> {
  await sql`delete from uploads where manifest_hash in ${sql([...manifestHashes])}`;
}
