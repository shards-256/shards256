import { hashNodeRequest, nodeSigningKey, sha256Hex, signHybrid } from "@shards256/crypto";
import type { Hex, ProtocolConfig } from "@shards256/types";
import type { NodeKeySet } from "./keystore.ts";

const REQUEST_TIMEOUT_MS = 15_000;

export interface ApiOptions {
  apiUrl: string;
  chainId: number;
  operatorRegistry: Hex;
  operator: Hex;
}

/** An answer other than 2xx, with the reason the API gave. */
export class ApiError extends Error {
  override name = "ApiError";
  readonly status: number;
  constructor(status: number, reason: string) {
    super(`The API answered ${status}: ${reason}`);
    this.status = status;
  }
}

async function send(apiUrl: string, method: "GET" | "POST", path: string, body: string, headers: Record<string, string> = {}): Promise<unknown> {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(method === "POST" && { body }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.ok) return response.json();
  const answer = (await response.json().catch(() => null)) as { error?: unknown } | null;
  throw new ApiError(response.status, typeof answer?.error === "string" ? answer.error : response.statusText);
}

/** The API accepts these without a signature, because their hashes are registered onchain. */
export async function sendPublicKeys({ apiUrl }: ApiOptions, { publicKeys }: NodeKeySet): Promise<void> {
  const { mldsaPublicKey, mlkemPublicKey } = publicKeys;
  await send(apiUrl, "POST", "/node/keys", JSON.stringify({ mldsaPublicKey, mlkemPublicKey }));
}

/** Largest file that the API takes, before encryption. */
export async function readMaxFileBytes({ apiUrl }: ApiOptions): Promise<number> {
  return ((await send(apiUrl, "GET", "/config", "")) as ProtocolConfig).maxUploadBytes;
}

async function sendSigned(options: ApiOptions, keySet: NodeKeySet, method: "GET" | "POST", path: string, value?: unknown): Promise<unknown> {
  const body = value === undefined ? "" : JSON.stringify(value);
  const { chainId, operatorRegistry, operator } = options;
  const sentAt = Math.floor(Date.now() / 1000);
  const digest = hashNodeRequest({
    chainId,
    operatorRegistry,
    operator,
    method,
    path,
    sentAt,
    bodyHash: sha256Hex(new TextEncoder().encode(body)),
  });
  const signature = await signHybrid(digest, nodeSigningKey(keySet.secrets));
  return send(options.apiUrl, method, path, body, {
    "x-shards256-operator": operator,
    "x-shards256-sent-at": String(sentAt),
    "x-shards256-mldsa": signature.mldsa,
    "x-shards256-ecdsa": signature.ecdsa,
  });
}

/** Sends a request that both signing keys of the node confirm. The type of the answer is the API's promise, not a check. */
export const postSigned = async <Answer = { ok: true }>(options: ApiOptions, keySet: NodeKeySet, path: string, value?: unknown): Promise<Answer> =>
  (await sendSigned(options, keySet, "POST", path, value)) as Answer;

export const getSigned = async <Answer>(options: ApiOptions, keySet: NodeKeySet, path: string): Promise<Answer> =>
  (await sendSigned(options, keySet, "GET", path)) as Answer;
