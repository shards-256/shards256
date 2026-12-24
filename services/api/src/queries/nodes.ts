import { equalHex, hashReceipt, isHybridValid, sha256Hex, verifyHybrid, type HybridPublicKey } from "@shards256/crypto";
import type { Hex, HybridSignature, JobTemplateId, NodeJob, ReceiptBody } from "@shards256/types";
import type { Transaction } from "@shards256/db";
import { RequestError } from "../http.ts";

/** None of the keys the node could honestly have used signed the receipt. */
export class ReceiptSignatureError extends RequestError {
  override name = "ReceiptSignatureError";
}

const KEY_ALGORITHMS = { mldsa: "ml-dsa-44", mlkem: "ml-kem-768-x25519" } as const;

/**
 * Stores the full public keys of a node. They need no signature: a key is accepted only when its hash is
 * the one that some operator registered onchain.
 */
export async function storePublicKeys(sql: Transaction, keys: { mldsaPublicKey: Hex; mlkemPublicKey: Hex }): Promise<void> {
  const mldsaHash = sha256Hex(keys.mldsaPublicKey);
  const mlkemHash = sha256Hex(keys.mlkemPublicKey);
  const registered = await sql`
    select 1 from node_keys where mldsa_key_hash = ${mldsaHash} and mlkem_key_hash = ${mlkemHash} limit 1`;
  if (registered.length === 0) throw new RequestError(404, "No operator has registered these keys, or the block is not indexed yet");
  await sql`
    insert into node_public_keys ${sql([
      { key_hash: mldsaHash, algorithm: KEY_ALGORITHMS.mldsa, public_key: keys.mldsaPublicKey },
      { key_hash: mlkemHash, algorithm: KEY_ALGORITHMS.mlkem, public_key: keys.mlkemPublicKey },
    ])}
    on conflict do nothing`;
}

export interface NodeKeys extends HybridPublicKey {
  mldsaKeyHash: Hex;
}

/** Keys the operator had registered at a Unix time, as OperatorRegistry.keysAt, or has now. Null without a full public key. */
export async function readNodeKeys(sql: Transaction, operator: string, at: number | "now"): Promise<NodeKeys | null> {
  const [row] = await sql<{ ecdsa_address: Hex; mldsa_key_hash: Hex; public_key: Hex | null }[]>`
    select ecdsa_address, mldsa_key_hash, public_key
    from node_keys
    join chain_blocks on chain_blocks.number = node_keys.block_number
    left join node_public_keys on key_hash = mldsa_key_hash
    where operator = ${operator} ${at === "now" ? sql`` : sql`and mined_at <= to_timestamp(${at}::float8)`}
    order by node_keys.block_number desc, log_index desc limit 1`;
  return row?.public_key ? { ecdsaAddress: row.ecdsa_address, mldsaKeyHash: row.mldsa_key_hash, mldsaPublicKey: row.public_key } : null;
}

interface JobRow {
  id: Hex;
  pool_id: Hex;
  client: Hex;
  template: JobTemplateId;
  payload_hash: Hex;
  payload_uri: string;
  submitted_at: Date;
  deadline: Date;
  started: boolean;
}

const unixSeconds = (date: Date): number => Math.floor(date.getTime() / 1000);

/** Jobs of the operator that still hold their payment in escrow and have no receipt. */
const selectOpenJobs = (sql: Transaction, operator: string, jobId: string | null) => sql<JobRow[]>`
  select jobs.id, jobs.pool_id, jobs.client, jobs.template, jobs.payload_hash, jobs.payload_uri, jobs.deadline,
    chain_blocks.mined_at as submitted_at, execution.job_id is not null as started
  from jobs
  join chain_blocks on chain_blocks.number = jobs.block_number
  left join job_executions execution on execution.job_id = jobs.id
  where jobs.operator = ${operator} and execution.failed_at is null
    and not exists (select 1 from job_events where job_events.job_id = jobs.id)
    and not exists (select 1 from receipts where receipts.job_id = jobs.id)
    ${jobId === null ? sql`and jobs.deadline > now()` : sql`and jobs.id = ${jobId}`}
  order by jobs.block_number, jobs.id`;

export async function listNodeJobs(sql: Transaction, operator: string): Promise<NodeJob[]> {
  const rows = await selectOpenJobs(sql, operator, null);
  return rows.map((row) => ({
    jobId: row.id,
    poolId: row.pool_id,
    client: row.client,
    template: row.template,
    payloadHash: row.payload_hash,
    payloadUri: row.payload_uri,
    submittedAt: unixSeconds(row.submitted_at),
    deadline: unixSeconds(row.deadline),
    started: row.started,
  }));
}

export async function requireOpenJob(sql: Transaction, operator: string, jobId: string): Promise<JobRow> {
  const [job] = await selectOpenJobs(sql, operator, jobId);
  if (!job) throw new RequestError(404, "No open job of this operator has that id");
  return job;
}

export async function startJob(sql: Transaction, operator: string, jobId: string): Promise<void> {
  await requireOpenJob(sql, operator, jobId);
  await sql`insert into job_executions (job_id, started_at) values (${jobId}, now()) on conflict do nothing`;
}

export async function failJob(sql: Transaction, operator: string, jobId: string, reason: string): Promise<void> {
  await requireOpenJob(sql, operator, jobId);
  const updated = await sql`
    update job_executions set failed_at = now(), failure_reason = ${reason} where job_id = ${jobId} returning 1`;
  if (updated.length === 0) throw new RequestError(409, "The job has not been started");
}

/**
 * Stores a receipt after checking everything the API can check: the job, its deadline, the stored result and both signatures.
 * The orchestrator checks it again before it goes into an epoch, so the result columns stay empty here.
 */
export async function storeReceipt(
  sql: Transaction,
  operator: string,
  receipt: { body: ReceiptBody; signature: HybridSignature },
  domain: { chainId: number; jobMarket: Hex },
): Promise<void> {
  const { body, signature } = receipt;
  if (body.chainId !== domain.chainId || !equalHex(body.jobMarket, domain.jobMarket) || body.operator !== operator) {
    throw new RequestError(400, "The receipt belongs to another chain, contract or operator");
  }

  const [existing] = await sql<{ mldsa_signature: Hex; ecdsa_signature: Hex }[]>`
    select mldsa_signature, ecdsa_signature from receipts where job_id = ${body.jobId} and operator = ${operator}`;
  if (existing) {
    // A node repeats a request whose answer it did not get.
    if (existing.mldsa_signature === signature.mldsa && existing.ecdsa_signature === signature.ecdsa) return;
    throw new RequestError(409, "The job already has another receipt");
  }

  const job = await requireOpenJob(sql, operator, body.jobId);
  if (body.poolId !== job.pool_id || body.inputHash !== job.payload_hash) {
    throw new RequestError(400, "The receipt names another pool or input than the job");
  }
  if (body.startedAt < unixSeconds(job.submitted_at) || body.finishedAt < body.startedAt || body.finishedAt > unixSeconds(job.deadline)) {
    throw new RequestError(400, "The receipt times are outside the time of the job");
  }
  const [result] = await sql`
    select 1 from results
    where manifest_hash = ${body.outputHash} and job_id = ${body.jobId} and operator = ${operator} and verified_at is not null`;
  if (!result) throw new RequestError(409, "The result named in the receipt has not been uploaded");
  const keys = await readNodeKeys(sql, operator, body.finishedAt);
  if (!keys) throw new RequestError(409, "The public keys of that time have not been sent");
  if (!isHybridValid(await verifyHybrid(signature, hashReceipt(body), keys))) {
    // A rotation during the job is a mistake, not a false signature.
    const others = await Promise.all([readNodeKeys(sql, operator, body.startedAt), readNodeKeys(sql, operator, "now")]);
    for (const other of others) {
      if (other && isHybridValid(await verifyHybrid(signature, hashReceipt(body), other))) {
        throw new RequestError(400, "The receipt is signed with keys that were not registered when the job finished");
      }
    }
    throw new ReceiptSignatureError(400, "A receipt signature is not valid");
  }

  const inserted = await sql`
    insert into receipts ${sql({
      job_id: body.jobId,
      pool_id: body.poolId,
      operator,
      input_hash: body.inputHash,
      output_hash: body.outputHash,
      attestation_digest: body.attestationDigest,
      gpu_seconds: body.gpuSeconds,
      started_at: body.startedAt,
      finished_at: body.finishedAt,
      mldsa_key_hash: keys.mldsaKeyHash,
      mldsa_signature: signature.mldsa,
      ecdsa_signature: signature.ecdsa,
    })}
    on conflict do nothing returning 1`;
  if (inserted.length === 0) throw new RequestError(409, "The job already has another receipt");
}

export interface SignedNodeRequest {
  operator: Hex;
  path: string;
  sentAt: number;
  body: Buffer;
  mldsaPublicKey: Hex;
  signature: HybridSignature;
}

/** Keeps the request as evidence for a slash. */
export async function recordRefusedReceipt(sql: Transaction, jobId: string, request: SignedNodeRequest): Promise<void> {
  await sql`
    insert into refused_receipts ${sql({
      job_id: jobId,
      operator: request.operator,
      path: request.path,
      sent_at: request.sentAt,
      body: request.body.toString("utf8"),
      mldsa_public_key: request.mldsaPublicKey,
      mldsa_signature: request.signature.mldsa,
      ecdsa_signature: request.signature.ecdsa,
    })}
    on conflict do nothing`;
}
