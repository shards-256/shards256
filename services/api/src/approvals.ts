import { approvalMessage, equalHex, hashKeySet, hashRegistration, isHybridValid, sha256Hex, statementWithoutTee, verifyHybrid } from "@shards256/crypto";
import type { Store } from "@shards256/db";
import type { ApprovalRequest, Hex } from "@shards256/types";
import type { PublicClient } from "viem";
import { publicKeyToAddress } from "viem/utils";
import { z } from "zod";
import { RequestError } from "./http.ts";
import { hexOf, HYBRID_KEM_KEY_BYTES, parseJson, walletSignature } from "./parse.ts";

const ECDSA_KEY_BYTES = 65;
const ECDSA_SIGNATURE_BYTES = 65;
const MLDSA_KEY_BYTES = 1_312;
const MLDSA_SIGNATURE_BYTES = 2_420;

const requestSchema = z.strictObject({
  registration: z.strictObject({
    format: z.literal("shards256-node-registration"),
    version: z.literal(1),
    chainId: z.int(),
    operatorRegistry: hexOf(20),
    operator: hexOf(20),
    ecdsaPublicKey: hexOf(ECDSA_KEY_BYTES),
    mldsaPublicKey: hexOf(MLDSA_KEY_BYTES),
    mlkemPublicKey: hexOf(HYBRID_KEM_KEY_BYTES),
    attestation: z
      .string()
      .regex(/^0x([\da-f]{2})+$/i, { error: "must be a 0x hex value" })
      .transform((value) => value.toLowerCase() as Hex),
    signature: z.strictObject({ mldsa: hexOf(MLDSA_SIGNATURE_BYTES), ecdsa: hexOf(ECDSA_SIGNATURE_BYTES) }),
  }),
  walletSignature,
}) satisfies z.ZodType<ApprovalRequest>;

export interface ApprovalOptions {
  store: Store;
  chain: PublicClient;
  chainId: number;
  operatorRegistry: Hex;
}

/** `POST /approvals`, testnet only: checks a registration file, then queues its keys for the orchestrator to approve. */
export const createApprovals =
  ({ store, chain, chainId, operatorRegistry }: ApprovalOptions) =>
  async (body: Buffer): Promise<{ keySetHash: Hex }> => {
    const { registration, walletSignature: signature } = parseJson(requestSchema, body);
    const { operator, ecdsaPublicKey, mldsaPublicKey, mlkemPublicKey, attestation } = registration;
    if (registration.chainId !== chainId || !equalHex(registration.operatorRegistry, operatorRegistry)) {
      throw new RequestError(400, "The file was made for another chain or another OperatorRegistry");
    }
    // Nobody would have reviewed a TEE report here, and the approval would look as if someone had.
    if (!equalHex(attestation, statementWithoutTee(registration))) {
      throw new RequestError(409, "Keys with a TEE report are reviewed by the team");
    }
    const keys = { mldsaPublicKey, ecdsaAddress: publicKeyToAddress(ecdsaPublicKey) };
    if (!isHybridValid(await verifyHybrid(registration.signature, hashRegistration(registration), keys))) {
      throw new RequestError(400, "The signatures do not match the keys in the file");
    }

    const mldsaKeyHash = sha256Hex(mldsaPublicKey);
    const mlkemKeyHash = sha256Hex(mlkemPublicKey);
    const keySetHash = hashKeySet({ ecdsaPublicKey, mldsaKeyHash, mlkemKeyHash, attestation });
    // Without this, anyone could replace the approval of another operator. Asks the chain, because the wallet may be a contract.
    if (!(await chain.verifyMessage({ address: operator, message: approvalMessage(keySetHash), signature }))) {
      throw new RequestError(401, "The signature is not from the wallet in the file");
    }

    await store.write(async (sql) => {
      await sql`
        insert into approval_requests (operator, key_set_hash) values (${operator}, ${keySetHash})
        on conflict (operator) do update set key_set_hash = excluded.key_set_hash, requested_at = now(), approved_at = null`;
      await sql`
        insert into node_public_keys ${sql([
          { key_hash: mldsaKeyHash, algorithm: "ml-dsa-44", public_key: mldsaPublicKey },
          { key_hash: mlkemKeyHash, algorithm: "ml-kem-768-x25519", public_key: mlkemPublicKey },
        ])}
        on conflict do nothing`;
    });
    return { keySetHash };
  };
