import { openAsBlob } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describeError } from "@shards256/config";
import { hashManifest } from "@shards256/crypto";
import type { HybridSignature, PayloadManifest, ReceiptBody, UploadTicket } from "@shards256/types";
import { ApiError, postSigned, type ApiOptions } from "./api-client.ts";
import type { NodeKeySet } from "./keystore.ts";

const DIRECTORY_MODE = 0o700;
const UPLOAD_TIMEOUT_MS = 5 * 60_000;
const DELIVERY_FILE = "delivery.json";
const RESULT_FILE = "result.enc";
/** A directory gets this ending until everything in it is written. */
const DRAFT_ENDING = ".draft";

const NOT_FOUND = 404;
const CONFLICT = 409;
/** Answers that will not change when the same request is sent again. A job that is over gives NOT_FOUND, so nothing stays here for ever. */
const FINAL_ANSWERS = [400, NOT_FOUND, 413];

/** A finished job: what the API still has to receive. Neither file holds a secret, because the result is encrypted for the client. */
export interface Delivery {
  manifest: PayloadManifest;
  receipt: { body: ReceiptBody; signature: HybridSignature };
}

/** Finished jobs on disk. They survive a restart and an API that does not answer. */
export interface Outbox {
  /** Directory to write the encrypted result to, before `add`. */
  createDraft: (jobId: string) => Promise<{ resultPath: string }>;
  add: (jobId: string, delivery: Delivery) => Promise<void>;
  has: (jobId: string) => Promise<boolean>;
  /** Tries to deliver every job once. Returns what stopped a delivery that is still waiting. */
  flush: (api: ApiOptions, keySet: NodeKeySet) => Promise<string | null>;
}

const hasStatus = (error: unknown, ...statuses: number[]): boolean => error instanceof ApiError && statuses.includes(error.status);

async function uploadResult(api: ApiOptions, keySet: NodeKeySet, { manifest, receipt }: Delivery, resultPath: string): Promise<void> {
  const path = `/node/jobs/${receipt.body.jobId}/result`;
  const { uploadUrl } = await postSigned<UploadTicket>(api, keySet, path, { manifest });
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "content-type": "application/octet-stream" },
    body: await openAsBlob(resultPath),
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  try {
    // Storage refuses a file it already has, for example after an answer that got lost. The check below then passes.
    await postSigned(api, keySet, `${path}/verify`, { manifestHash: hashManifest(manifest) });
  } catch (error) {
    throw response.ok ? error : new Error(`Storage answered ${response.status} to the upload of a result`);
  }
}

async function deliver(api: ApiOptions, keySet: NodeKeySet, delivery: Delivery, resultPath: string): Promise<void> {
  const sendReceipt = () => postSigned(api, keySet, "/node/receipts", delivery.receipt);
  try {
    // First, because after a restart the API may have everything already. It accepts the same receipt again.
    await sendReceipt();
  } catch (error) {
    if (!hasStatus(error, CONFLICT)) throw error;
    await uploadResult(api, keySet, delivery, resultPath);
    await sendReceipt();
  }
}

export function openOutbox(directory: string): Outbox {
  const pathOf = (jobId: string) => join(directory, jobId);
  const draftOf = (jobId: string) => `${pathOf(jobId)}${DRAFT_ENDING}`;

  const list = async (): Promise<string[]> => {
    await mkdir(directory, { recursive: true, mode: DIRECTORY_MODE });
    return (await readdir(directory)).filter((name) => !name.endsWith(DRAFT_ENDING));
  };

  return {
    createDraft: async (jobId) => {
      await rm(draftOf(jobId), { recursive: true, force: true });
      await mkdir(draftOf(jobId), { recursive: true, mode: DIRECTORY_MODE });
      return { resultPath: join(draftOf(jobId), RESULT_FILE) };
    },
    add: async (jobId, delivery) => {
      await writeFile(join(draftOf(jobId), DELIVERY_FILE), JSON.stringify(delivery));
      // One step, so a crash cannot leave half a delivery.
      await rename(draftOf(jobId), pathOf(jobId));
    },
    has: async (jobId) => (await list()).includes(jobId),
    flush: async (api, keySet) => {
      let problem: string | null = null;
      for (const jobId of await list()) {
        const delivery = JSON.parse(await readFile(join(pathOf(jobId), DELIVERY_FILE), "utf8")) as Delivery;
        try {
          await deliver(api, keySet, delivery, join(pathOf(jobId), RESULT_FILE));
          console.log(`[node-agent] Job ${jobId}: the API has the result and the receipt`);
        } catch (error) {
          // Anything else, such as no connection, is worth another try.
          if (!hasStatus(error, ...FINAL_ANSWERS)) {
            problem = `Job ${jobId}: finished, but not delivered yet. ${describeError(error)}`;
            continue;
          }
          console.error(`[node-agent] Job ${jobId}: the API refused the result. ${describeError(error)}`);
        }
        await rm(pathOf(jobId), { recursive: true });
      }
      return problem;
    },
  };
}
