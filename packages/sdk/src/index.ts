import type { JobTemplateId, Receipt } from "@shard256/types";

export {
  deriveResultKey,
  encryptBytesForNode,
  matchesRegisteredKey,
  resultKeyMessage,
  sha256Hex,
  type EncryptedPayloadBytes,
} from "@shard256/crypto";

export type * from "@shard256/types";

export const JOB_TEMPLATES: readonly JobTemplateId[] = [
  "robot-sim",
  "synthetic-data",
  "vla-finetune",
  "general-inference",
];

/**
 * Checks whether a job receipt satisfies all post-quantum, classical, Merkle epoch,
 * and Bitcoin anchoring invariants reported by the indexer.
 */
export function isReceiptVerified(receipt: Receipt): boolean {
  const { mldsaValid, ecdsaValid, inEpochRoot, anchored } = receipt.checks;
  return mldsaValid && ecdsaValid && inEpochRoot && anchored;
}
