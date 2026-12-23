import { describeError } from "@shards256/config";
import { equalHex, hashReceipt, sha256Hex, verifyHybrid, type HybridVerification } from "@shards256/crypto";
import type { Store } from "@shards256/db";
import type { Hex, HybridSignature, ReceiptBody } from "@shards256/types";
import { zeroHash } from "viem";
import type { Chain, OnchainJob, OnchainKeys } from "./chain.ts";
import { receiptBody, type ReceiptBodyRow, type ReceiptDomain } from "./receipt-row.ts";

const RECEIPTS_PER_STEP = 50;

/** Same values as the check on receipts.rejection in the database. */
export type Rejection =
  | "job_mismatch"
  | "job_closed"
  | "invalid_time"
  | "invalid_output"
  | "unregistered_key"
  | "invalid_signature"
  | "attestation_mismatch";

export interface CheckedReceipt {
  body: ReceiptBody;
  signature: HybridSignature;
  mldsaPublicKey: Hex;
}

/** Decides on one receipt. `job` and `keys` must come from the contracts, with the keys of the time the job finished. */
export async function checkReceipt(
  { body, signature, mldsaPublicKey }: CheckedReceipt,
  job: OnchainJob,
  keys: OnchainKeys,
): Promise<HybridVerification & { rejection: Rejection | null }> {
  const registered = equalHex(sha256Hex(mldsaPublicKey), keys.mldsaKeyHash);
  const signatures = await verifyHybrid(signature, hashReceipt(body), { mldsaPublicKey, ecdsaAddress: keys.ecdsaAddress });

  const rejection = (): Rejection | null => {
    if (!equalHex(job.poolId, body.poolId) || !equalHex(job.operator, body.operator) || !equalHex(job.payloadHash, body.inputHash)) {
      return "job_mismatch";
    }
    if (job.status !== "open") return "job_closed";
    if (body.startedAt < job.submittedAt || body.finishedAt < body.startedAt || body.finishedAt > job.deadline) return "invalid_time";
    if (body.outputHash === zeroHash) return "invalid_output";
    if (!registered) return "unregistered_key";
    if (!signatures.mldsaValid || !signatures.ecdsaValid) return "invalid_signature";
    // The team approved this report together with the keys, so a node cannot swap the machine behind them.
    if (!equalHex(keys.attestationHash, body.attestationDigest)) return "attestation_mismatch";
    return null;
  };
  return { ...signatures, rejection: rejection() };
}

interface PendingRow extends ReceiptBodyRow {
  mldsa_signature: Hex;
  ecdsa_signature: Hex;
  public_key: Hex;
}

/** Checks the receipts that arrived since the last step and stores each result once. */
export async function checkNewReceipts(store: Store, chain: Chain, domain: ReceiptDomain): Promise<void> {
  const rows = await store.read(
    (sql) => sql<PendingRow[]>`
      select receipts.*, node_public_keys.public_key
      from receipts join node_public_keys on key_hash = mldsa_key_hash
      where mldsa_valid is null order by received_at limit ${RECEIPTS_PER_STEP}`,
  );
  for (const row of rows) {
    try {
      const body = receiptBody(row, domain);
      const [job, keys] = await Promise.all([chain.job(body.jobId), chain.nodeKeys(body.operator, body.finishedAt)]);
      // The API accepts receipts of indexed jobs only, so this RPC node is behind. A later step tries again.
      if (job.status === "none") throw new Error("the job is not on this RPC node yet");

      const signature = { mldsa: row.mldsa_signature, ecdsa: row.ecdsa_signature };
      const { mldsaValid, ecdsaValid, rejection } = await checkReceipt({ body, signature, mldsaPublicKey: row.public_key }, job, keys);
      await store.write(
        (sql) => sql`
          update receipts set mldsa_valid = ${mldsaValid}, ecdsa_valid = ${ecdsaValid}, rejection = ${rejection}
          where job_id = ${row.job_id} and mldsa_valid is null`,
      );
      console.log(`[orchestrator] receipt ${row.job_id}: ${rejection ?? "accepted"}`);
    } catch (error) {
      console.error(`[orchestrator] receipt ${row.job_id} not checked, will try again:`, describeError(error));
    }
  }
}
