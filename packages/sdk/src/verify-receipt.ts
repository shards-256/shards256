import { decodeAnchor, equalHex, hashReceipt, sha256Hex, verifyHybrid, verifyMerkleProof } from "@shards256/crypto";
import type { Hex, SignedReceipt } from "@shards256/types";

/** `pending` means the network has not reached that step yet. It is never a success. */
export type CheckResult = "pass" | "fail" | "pending";

export interface ReceiptReport {
  /** The receipt belongs to this chain and contract, and names the job's recorded pool, operator and input. */
  job: CheckResult;
  mldsa: CheckResult;
  ecdsa: CheckResult;
  /** The receipt is a leaf of the epoch root stored on-chain. */
  epoch: CheckResult;
  /** The same root is in a confirmed Bitcoin transaction. */
  anchor: CheckResult;
  verified: boolean;
}

export interface AnchorTransaction {
  opReturns: readonly Hex[];
  confirmations: number;
}

/**
 * Trusted reads. They must go to a chain RPC and a Bitcoin node or explorer, not to the API that served
 * the receipt. Each one resolves to null when the record does not exist and throws when it cannot be read.
 */
export interface ReceiptSources {
  readJob: (jobId: Hex) => Promise<{ poolId: Hex; operator: Hex; inputHash: Hex } | null>;
  /** Keys that were registered for the operator at a Unix time. */
  readNodeKeys: (operator: Hex, at: number) => Promise<{ mldsaKeyHash: Hex; ecdsaAddress: Hex } | null>;
  readEpochRoot: (epoch: number) => Promise<Hex | null>;
  readAnchor: (txid: string) => Promise<AnchorTransaction | null>;
}

export interface VerifyReceiptOptions {
  chainId: number;
  jobMarket: Hex;
  bitcoinConfirmations: number;
  sources: ReceiptSources;
}

const result = (passed: boolean): CheckResult => (passed ? "pass" : "fail");

export async function verifyReceipt(receipt: SignedReceipt, options: VerifyReceiptOptions): Promise<ReceiptReport> {
  const { sources } = options;
  const { body, signature, mldsaPublicKey, epoch } = receipt;
  const digest = hashReceipt(body);

  const [job, keys, root, anchorTx] = await Promise.all([
    sources.readJob(body.jobId),
    sources.readNodeKeys(body.operator, body.finishedAt),
    epoch ? sources.readEpochRoot(epoch.number) : null,
    receipt.bitcoinAnchorTx ? sources.readAnchor(receipt.bitcoinAnchorTx) : null,
  ]);

  const jobMatches =
    job !== null &&
    body.chainId === options.chainId &&
    equalHex(body.jobMarket, options.jobMarket) &&
    equalHex(job.poolId, body.poolId) &&
    equalHex(job.operator, body.operator) &&
    equalHex(job.inputHash, body.inputHash);

  const signatures = keys
    ? await verifyHybrid(signature, digest, { mldsaPublicKey, ecdsaAddress: keys.ecdsaAddress })
    : { mldsaValid: false, ecdsaValid: false };
  const registeredKey = keys !== null && equalHex(sha256Hex(mldsaPublicKey), keys.mldsaKeyHash);

  const epochResult: CheckResult = epoch && root ? result(verifyMerkleProof(root, digest, epoch.proof)) : "pending";

  let anchorResult: CheckResult = "pending";
  if (epoch && root && receipt.bitcoinAnchorTx) {
    const anchored =
      anchorTx?.opReturns.some((data) => {
        const anchor = decodeAnchor(data);
        return anchor !== null && anchor.epoch === epoch.number && equalHex(anchor.receiptRoot, root);
      }) ?? false;
    if (!anchored) anchorResult = "fail";
    else if (anchorTx!.confirmations >= options.bitcoinConfirmations) anchorResult = "pass";
  }

  const report = {
    job: result(jobMatches),
    mldsa: result(registeredKey && signatures.mldsaValid),
    ecdsa: result(signatures.ecdsaValid),
    epoch: epochResult,
    anchor: anchorResult,
  };
  return { ...report, verified: Object.values(report).every((check) => check === "pass") };
}
