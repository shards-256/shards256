import type { IncomingHttpHeaders } from "node:http";
import { hashNodeRequest, isHybridValid, sha256Hex, verifyHybrid } from "@shards256/crypto";
import type { Hex } from "@shards256/types";
import { z } from "zod";
import type { Store } from "@shards256/db";
import { RequestError } from "./http.ts";
import { recordHeartbeat } from "./queries/heartbeats.ts";
import { failJob, listNodeJobs, readNodeKeys, startJob, storePublicKeys, storeReceipt } from "./queries/nodes.ts";

/** Limits how long a recorded request can be sent again. Every route below can take a repeat. */
const MAX_CLOCK_DIFFERENCE_SECONDS = 60;
const MAX_REASON_LENGTH = 500;
const ML_DSA_44_SIGNATURE_BYTES = 2_420;
const ML_DSA_44_KEY_BYTES = 1_312;
/** ML-KEM-768 key followed by an X25519 key. */
const HYBRID_KEM_KEY_BYTES = 1_216;
const ECDSA_SIGNATURE_BYTES = 65;

const hexOf = (bytes: number) =>
  z
    .string()
    .regex(new RegExp(`^0x[\\da-fA-F]{${bytes * 2}}$`), { error: `must be ${bytes} bytes as 0x hex` })
    .transform((value) => value.toLowerCase() as Hex);
const secondsField = z.int().nonnegative();
const signatureSchema = z.strictObject({ mldsa: hexOf(ML_DSA_44_SIGNATURE_BYTES), ecdsa: hexOf(ECDSA_SIGNATURE_BYTES) });

const headerSchema = z.object({
  "x-shards256-operator": hexOf(20),
  "x-shards256-sent-at": z.string().regex(/^\d{1,12}$/).transform(Number),
  "x-shards256-mldsa": hexOf(ML_DSA_44_SIGNATURE_BYTES),
  "x-shards256-ecdsa": hexOf(ECDSA_SIGNATURE_BYTES),
});
const keysSchema = z.strictObject({ mldsaPublicKey: hexOf(ML_DSA_44_KEY_BYTES), mlkemPublicKey: hexOf(HYBRID_KEM_KEY_BYTES) });
const jobUpdateSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("started") }),
  z.strictObject({ status: z.literal("failed"), reason: z.string().trim().min(1).max(MAX_REASON_LENGTH) }),
]);
const receiptSchema = z.strictObject({
  body: z.strictObject({
    chainId: z.int(),
    jobMarket: hexOf(20),
    jobId: hexOf(32),
    poolId: hexOf(32),
    operator: hexOf(20),
    inputHash: hexOf(32),
    outputHash: hexOf(32),
    attestationDigest: hexOf(32),
    gpuSeconds: secondsField,
    startedAt: secondsField,
    finishedAt: secondsField,
  }),
  signature: signatureSchema,
});

export interface NodeRouteOptions {
  store: Store;
  chainId: number;
  operatorRegistry: Hex;
  jobMarket: Hex;
  heartbeatSeconds: number;
}

export interface NodeCall {
  method: string;
  /** Path under /node, split at the slashes. */
  segments: readonly string[];
  path: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

function parse<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  throw new RequestError(400, `${issue.path.join(".") || "body"}: ${issue.message}`);
}

function parseJson<Schema extends z.ZodType>(schema: Schema, body: Buffer): z.output<Schema> {
  let value: unknown;
  try {
    value = JSON.parse(body.toString("utf8"));
  } catch {
    throw new RequestError(400, "The body is not valid JSON");
  }
  return parse(schema, value);
}

/** Returns the operator whose two registered node keys signed this request. */
async function authenticate({ store, chainId, operatorRegistry }: NodeRouteOptions, call: NodeCall): Promise<Hex> {
  const headers = parse(headerSchema, call.headers);
  const operator = headers["x-shards256-operator"];
  const sentAt = headers["x-shards256-sent-at"];
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - sentAt) > MAX_CLOCK_DIFFERENCE_SECONDS) throw new RequestError(401, "The request is too old, or the node's clock is wrong");

  const keys = await store.read((sql) => readNodeKeys(sql, operator, "now"));
  if (!keys) throw new RequestError(401, "The operator is not registered, or has not sent its public keys");
  const digest = hashNodeRequest({
    chainId,
    operatorRegistry,
    operator,
    method: call.method === "GET" ? "GET" : "POST",
    path: call.path,
    sentAt,
    bodyHash: sha256Hex(call.body),
  });
  const signature = { mldsa: headers["x-shards256-mldsa"], ecdsa: headers["x-shards256-ecdsa"] };
  if (!isHybridValid(await verifyHybrid(signature, digest, keys))) throw new RequestError(401, "The request signature is not valid");
  return operator;
}

/** Handles everything under /node. Returns the response body, or undefined when no route matches. */
export async function handleNodeCall(options: NodeRouteOptions, call: NodeCall): Promise<unknown> {
  const { store } = options;
  const [resource, id, ...rest] = call.segments;
  const route = rest.length === 0 ? `${call.method} ${resource}${id === undefined ? "" : "/:id"}` : null;

  switch (route) {
    case "POST keys": {
      const keys = parseJson(keysSchema, call.body);
      await store.write((sql) => storePublicKeys(sql, keys));
      return { ok: true };
    }
    case "POST heartbeat": {
      const operator = await authenticate(options, call);
      await store.write((sql) => recordHeartbeat(sql, operator, options.heartbeatSeconds));
      return { ok: true };
    }
    case "GET jobs": {
      const operator = await authenticate(options, call);
      return store.read((sql) => listNodeJobs(sql, operator));
    }
    case "POST jobs/:id": {
      const operator = await authenticate(options, call);
      const jobId = parse(hexOf(32), id);
      const update = parseJson(jobUpdateSchema, call.body);
      await store.write((sql) =>
        update.status === "started" ? startJob(sql, operator, jobId) : failJob(sql, operator, jobId, update.reason),
      );
      return { ok: true };
    }
    case "POST receipts": {
      const operator = await authenticate(options, call);
      const receipt = parseJson(receiptSchema, call.body);
      await store.write((sql) => storeReceipt(sql, operator, receipt, options));
      return { ok: true };
    }
    default:
      return undefined;
  }
}
