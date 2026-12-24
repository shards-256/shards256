import type { IncomingHttpHeaders } from "node:http";
import { hashNodeRequest, isHybridValid, sha256Hex, verifyHybrid } from "@shards256/crypto";
import type { Hex } from "@shards256/types";
import { z } from "zod";
import type { Store } from "@shards256/db";
import { RequestError } from "./http.ts";
import { hexOf, HYBRID_KEM_KEY_BYTES, parse, parseJson } from "./parse.ts";
import { recordHeartbeat } from "./queries/heartbeats.ts";
import type { Results } from "./results.ts";
import {
  failJob,
  listNodeJobs,
  readNodeKeys,
  ReceiptSignatureError,
  recordRefusedReceipt,
  startJob,
  storePublicKeys,
  storeReceipt,
  type SignedNodeRequest,
} from "./queries/nodes.ts";

/** Limits how long a recorded request can be sent again. Every route below can take a repeat. */
const MAX_CLOCK_DIFFERENCE_SECONDS = 60;
const MAX_REASON_LENGTH = 500;
const ML_DSA_44_SIGNATURE_BYTES = 2_420;
const ML_DSA_44_KEY_BYTES = 1_312;
const ECDSA_SIGNATURE_BYTES = 65;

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
  results: Results;
}

export interface NodeCall {
  method: string;
  /** Path under /node, split at the slashes. */
  segments: readonly string[];
  path: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

/** Accepts a request that both registered node keys of an operator signed. */
async function readSignedRequest({ store, chainId, operatorRegistry }: NodeRouteOptions, call: NodeCall): Promise<SignedNodeRequest> {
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
  return { operator, path: call.path, sentAt, body: call.body, mldsaPublicKey: keys.mldsaPublicKey, signature };
}

const authenticate = async (options: NodeRouteOptions, call: NodeCall): Promise<Hex> => (await readSignedRequest(options, call)).operator;

/** Handles everything under /node. Returns the response body, or undefined when no route matches. */
export async function handleNodeCall(options: NodeRouteOptions, call: NodeCall): Promise<unknown> {
  const { store, results } = options;
  const [resource, id, ...rest] = call.segments;
  const route = `${call.method} ${[resource, ...(id === undefined ? [] : [":id"]), ...rest].join("/")}`;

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
    case "GET jobs/:id/input": {
      const operator = await authenticate(options, call);
      return results.readInput(operator, parse(hexOf(32), id));
    }
    case "POST jobs/:id/result": {
      const operator = await authenticate(options, call);
      return results.request(operator, parse(hexOf(32), id), call.body);
    }
    case "POST jobs/:id/result/verify": {
      const operator = await authenticate(options, call);
      await results.verify(operator, parse(hexOf(32), id), call.body);
      return { ok: true };
    }
    case "POST receipts": {
      const request = await readSignedRequest(options, call);
      const receipt = parseJson(receiptSchema, call.body);
      try {
        await store.write((sql) => storeReceipt(sql, request.operator, receipt, options));
      } catch (error) {
        if (error instanceof ReceiptSignatureError) await store.write((sql) => recordRefusedReceipt(sql, receipt.body.jobId, request));
        throw error;
      }
      return { ok: true };
    }
    default:
      return undefined;
  }
}
