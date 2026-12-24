import { describeError } from "@shards256/config";
import { equalHex, sha256Hex } from "@shards256/crypto";
import type { Store } from "@shards256/db";
import type { Hex, SlashReason } from "@shards256/types";
import { stringToBytes } from "viem";
import type { Chain, OnchainSlashCase } from "./chain.ts";
import { receiptBody, type ReceiptBodyRow, type ReceiptDomain } from "./receipt-row.ts";

/** Every case costs a transaction, so the rest waits for the next step. */
const CASES_PER_STEP = 20;
const EVIDENCE_FORMAT = "shards256-slash-evidence";
const EVIDENCE_VERSION = 1;

interface Finding {
  jobId: Hex;
  operator: Hex;
  reason: SlashReason;
  /** What the database knows. The onchain facts are added when the case is written down. */
  facts: Record<string, unknown>;
}

/**
 * Jobs that were refunded because no receipt came. A client gets the payment back, so a client could create such jobs
 * on purpose. That is why a job counts only when the node could have done it: the input was there, the node was not
 * busy with another job, and it did not report a failure in time.
 */
async function findMissedDeadlines(store: Store): Promise<Finding[]> {
  const rows = await store.read(
    (sql) => sql<{ job_id: Hex; operator: Hex; refund_tx: Hex; started_at: Date | null }[]>`
      select jobs.id as job_id, jobs.operator, refund.tx_hash as refund_tx, execution.started_at
      from jobs
      join job_events refund on refund.job_id = jobs.id and refund.kind = 'refunded'
      join chain_blocks submitted on submitted.number = jobs.block_number
      join uploads on uploads.manifest_hash = jobs.payload_hash and uploads.verified_at is not null
      left join job_executions execution on execution.job_id = jobs.id
      where not exists (select 1 from job_events other where other.job_id = jobs.id and other.kind <> 'refunded')
        and not exists (select 1 from receipts where receipts.job_id = jobs.id)
        and not exists (select 1 from slash_cases where slash_cases.job_id = jobs.id)
        and (execution.failed_at is null or execution.failed_at > jobs.deadline)
        and not exists (
          select 1 from jobs other
          join job_executions running on running.job_id = other.id
          left join receipts done on done.job_id = other.id
          where other.operator = jobs.operator and other.id <> jobs.id and running.started_at < jobs.deadline
            and coalesce(done.received_at, running.failed_at, other.deadline) > submitted.mined_at
        )
      order by jobs.block_number, jobs.id limit ${CASES_PER_STEP}`,
  );
  return rows.map((row) => ({
    jobId: row.job_id,
    operator: row.operator,
    reason: "missed_deadline",
    facts: { refundTransaction: row.refund_tx, nodeStartedAt: row.started_at?.toISOString() ?? null },
  }));
}

/** Receipts that name another attestation report than the one the operator registered. The node signed them. */
async function findAttestationFailures(store: Store, domain: ReceiptDomain): Promise<Finding[]> {
  const rows = await store.read(
    (sql) => sql<(ReceiptBodyRow & { mldsa_signature: Hex; ecdsa_signature: Hex; public_key: Hex })[]>`
      select receipts.*, node_public_keys.public_key
      from receipts join node_public_keys on key_hash = mldsa_key_hash
      where rejection = 'attestation_mismatch' and not exists (select 1 from slash_cases where slash_cases.job_id = receipts.job_id)
      order by received_at limit ${CASES_PER_STEP}`,
  );
  return rows.map((row) => ({
    jobId: row.job_id,
    operator: row.operator,
    reason: "attestation_failure",
    facts: {
      receipt: { body: receiptBody(row, domain), signature: { mldsa: row.mldsa_signature, ecdsa: row.ecdsa_signature } },
      mldsaPublicKey: row.public_key,
    },
  }));
}

interface RefusedRow {
  job_id: Hex;
  operator: Hex;
  path: string;
  sent_at: string;
  body: string;
  mldsa_public_key: Hex;
  mldsa_signature: Hex;
  ecdsa_signature: Hex;
}

/** Receipts whose signature the API refused. The signed request around them shows that they came from the node. */
async function findInvalidSignatures(store: Store): Promise<Finding[]> {
  const rows = await store.read(
    (sql) => sql<RefusedRow[]>`
      select * from refused_receipts
      where not exists (select 1 from slash_cases where slash_cases.job_id = refused_receipts.job_id)
      order by received_at limit ${CASES_PER_STEP}`,
  );
  return rows.map((row) => ({
    jobId: row.job_id,
    operator: row.operator,
    reason: "invalid_receipt_signature",
    facts: {
      request: {
        method: "POST",
        path: row.path,
        sentAt: Number(row.sent_at),
        body: row.body,
        signature: { mldsa: row.mldsa_signature, ecdsa: row.ecdsa_signature },
      },
      mldsaPublicKey: row.mldsa_public_key,
    },
  }));
}

export interface SlashingOptions {
  store: Store;
  chain: Chain;
  domain: ReceiptDomain & { operatorRegistry: Hex; operatorStaking: Hex };
}

const jsonValue = (_key: string, value: unknown): unknown => (typeof value === "bigint" ? value.toString() : value);

/** Writes the evidence down before anything is sent, so a stopped process cannot propose a case twice. */
async function recordCase({ store, chain, domain }: SlashingOptions, { jobId, operator, reason, facts }: Finding): Promise<void> {
  const [job, blockNumber, casesBefore] = await Promise.all([chain.job(jobId), chain.blockNumber(), chain.slashCaseCount()]);
  if (!equalHex(job.operator, operator)) throw new Error("this RPC node does not know the job with this operator");
  if (reason === "missed_deadline" && job.status !== "refunded") throw new Error("the refund is not on this RPC node yet");

  const evidence = JSON.stringify(
    { format: EVIDENCE_FORMAT, version: EVIDENCE_VERSION, reason, operator, jobId, ...domain, readAtBlock: blockNumber, job, ...facts },
    jsonValue,
    2,
  );
  await store.write(
    (sql) => sql`
      insert into slash_cases ${sql({
        job_id: jobId,
        operator,
        reason,
        evidence,
        evidence_hash: sha256Hex(stringToBytes(evidence)),
        cases_before: casesBefore.toString(),
      })}
      on conflict do nothing`,
  );
}

interface CaseRow {
  job_id: Hex;
  operator: Hex;
  reason: SlashReason;
  evidence_hash: Hex;
  cases_before: string;
  case_id: string | null;
}

/** Stores what the contract says about a case. */
const saveCase = (store: Store, jobId: Hex, caseId: bigint, { status, amount, phaseEndsAt }: OnchainSlashCase): Promise<unknown> =>
  store.write(
    (sql) => sql`
      update slash_cases set case_id = ${caseId.toString()}, status = ${status}, amount_wei = ${amount.toString()},
        phase_ends_at = to_timestamp(${Number(phaseEndsAt)}::float8)
      where job_id = ${jobId}`,
  );

/** The case that an earlier attempt sent, when the process stopped before it could save the id. */
async function findSentCase(chain: Chain, row: CaseRow): Promise<bigint | null> {
  for (let id = await chain.slashCaseCount(); id > BigInt(row.cases_before); id -= 1n) {
    if (equalHex((await chain.slashCase(id)).evidenceHash, row.evidence_hash)) return id;
  }
  return null;
}

async function proposeCase({ store, chain }: SlashingOptions, row: CaseRow): Promise<string | null> {
  let caseId = await findSentCase(chain, row);
  if (caseId === null) {
    const [{ payment }, minimumStake, stake] = await Promise.all([chain.job(row.job_id), chain.minimumStake(), chain.stakeOf(row.operator)]);
    // A missed job costs what it would have earned. A receipt that cannot be trusted costs the stake that a node needs to work.
    const penalty = row.reason === "missed_deadline" ? payment : minimumStake;
    const amount = penalty < stake ? penalty : stake;
    if (amount === 0n) {
      await store.write((sql) => sql`update slash_cases set status = 'no_stake' where job_id = ${row.job_id}`);
      return "not proposed, because the operator has no stake left";
    }
    await chain.proposeSlash(row.operator, row.reason, amount, row.evidence_hash);
    caseId = await findSentCase(chain, row);
    if (caseId === null) throw new Error("the case is not on this RPC node yet");
  }
  await saveCase(store, row.job_id, caseId, await chain.slashCase(caseId));
  return `case ${caseId} proposed`;
}

/** Follows a case to its end. The arbiter decides contested cases, never this service. */
async function advanceCase({ store, chain }: SlashingOptions, row: CaseRow, now: number): Promise<string | null> {
  const caseId = BigInt(row.case_id!);
  const before = await chain.slashCase(caseId);
  const phaseOver = before.phaseEndsAt <= now;
  if (before.status === "upheld" || (before.status === "proposed" && phaseOver)) await chain.executeSlash(caseId);
  // Without a decision in time the operator is cleared.
  else if (before.status === "contested" && phaseOver) await chain.dismissSlash(caseId);
  const after = await chain.slashCase(caseId);
  await saveCase(store, row.job_id, caseId, after);
  return after.status === before.status ? null : `case ${caseId} ${after.status}`;
}

/** Proposes a slash for every missed deadline and invalid receipt, and closes the cases whose time is over. */
export async function handleSlashes(options: SlashingOptions): Promise<void> {
  const { store, chain, domain } = options;
  const found = await Promise.all([findMissedDeadlines(store), findAttestationFailures(store, domain), findInvalidSignatures(store)]);
  for (const finding of found.flat()) {
    try {
      await recordCase(options, finding);
    } catch (error) {
      console.error(`[orchestrator] no slash case for job ${finding.jobId} yet, will try again:`, describeError(error));
    }
  }

  const rows = await store.read(
    (sql) => sql<CaseRow[]>`
      select job_id, operator, reason, evidence_hash, cases_before, case_id from slash_cases
      where status in ('pending', 'proposed', 'contested', 'upheld') order by created_at, job_id`,
  );
  if (rows.length === 0) return;
  if (!(await chain.canSlash())) throw new Error("the account of SLASHER_PRIVATE_KEY does not have the slasher role in OperatorStaking");
  const now = await chain.now();
  for (const row of rows) {
    try {
      const change = row.case_id === null ? await proposeCase(options, row) : await advanceCase(options, row, now);
      if (change) console.log(`[orchestrator] slash for job ${row.job_id}: ${change}`);
    } catch (error) {
      console.error(`[orchestrator] slash for job ${row.job_id} is stuck, will try again:`, describeError(error));
    }
  }
}
