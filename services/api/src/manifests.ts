import { JOB_TEMPLATE_IDS } from "@shards256/types";
import { z } from "zod";
import { hexOf, HYBRID_KEM_KEY_BYTES } from "./parse.ts";

/** ML-KEM-768 ciphertext followed by an X25519 key. */
const KEM_CIPHERTEXT_BYTES = 1_120;
const WRAP_IV_BYTES = 12;
/** AES-256 key with its GCM tag. */
const WRAPPED_KEY_BYTES = 48;

const manifestFields = {
  version: z.literal(1),
  recipientKeyHash: hexOf(32),
  kemCiphertext: hexOf(KEM_CIPHERTEXT_BYTES),
  plaintextBytes: z.int().nonnegative(),
  wrapIv: hexOf(WRAP_IV_BYTES),
  wrappedKey: hexOf(WRAPPED_KEY_BYTES),
  ciphertextHash: hexOf(32),
};

export const inputManifestSchema = z.strictObject({
  ...manifestFields,
  binding: z.strictObject({
    purpose: z.literal("input"),
    chainId: z.int(),
    jobMarket: hexOf(20),
    poolId: hexOf(32),
    template: z.enum(JOB_TEMPLATE_IDS),
    client: hexOf(20),
    resultPublicKey: hexOf(HYBRID_KEM_KEY_BYTES),
  }),
});

export const resultManifestSchema = z.strictObject({
  ...manifestFields,
  binding: z.strictObject({ purpose: z.literal("result"), chainId: z.int(), jobMarket: hexOf(20), jobId: hexOf(32) }),
});
