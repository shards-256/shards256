import { equalHex, hashManifest } from "@shards256/crypto";
import type { Store } from "@shards256/db";
import type { Hex, PayloadDownload, UploadTicket } from "@shards256/types";
import { z } from "zod";
import { RequestError } from "./http.ts";
import { resultManifestSchema } from "./manifests.ts";
import { hexOf, parseJson } from "./parse.ts";
import {
  createResult,
  deleteResults,
  listExpiredResults,
  markResultVerified,
  readJobInput,
  readReceiptResult,
  readResult,
} from "./queries/results.ts";
import type { FileCheck, FileStorage } from "./storage.ts";
import { inputPath } from "./uploads.ts";

const requestSchema = z.strictObject({ manifest: resultManifestSchema });
const verifySchema = z.strictObject({ manifestHash: hexOf(32) });

export interface ResultOptions {
  store: Store;
  storage: FileStorage;
  checkFile: FileCheck;
  chainId: number;
  jobMarket: Hex;
  /** Largest file before encryption. */
  maxUploadBytes: number;
}

/** Files of a job after its payment. The first three calls are for the node of the job, which has signed them. */
export interface Results {
  readInput: (operator: Hex, jobId: Hex) => Promise<PayloadDownload>;
  request: (operator: Hex, jobId: Hex, body: Buffer) => Promise<UploadTicket>;
  verify: (operator: Hex, jobId: Hex, body: Buffer) => Promise<void>;
  /** Public, because only the client's key opens the file. Null until the job has a receipt. */
  read: (jobId: string) => Promise<PayloadDownload | null>;
  /** Deletes results that no receipt names. */
  removeExpired: () => Promise<number>;
}

const resultPath = (manifestHash: string): string => `results/${manifestHash}`;

export function createResults({ store, storage, checkFile, chainId, jobMarket, maxUploadBytes }: ResultOptions): Results {
  return {
    readInput: async (operator, jobId) => {
      const { manifestHash, manifest } = await store.read((sql) => readJobInput(sql, operator, jobId));
      return { manifest, downloadUrl: await storage.createDownloadUrl(inputPath(manifestHash)) };
    },

    request: async (operator, jobId, body) => {
      const { manifest } = parseJson(requestSchema, body);
      const { binding } = manifest;
      if (binding.chainId !== chainId || !equalHex(binding.jobMarket, jobMarket) || binding.jobId !== jobId) {
        throw new RequestError(400, "The result was encrypted for another chain, JobMarket or job");
      }
      if (manifest.plaintextBytes > maxUploadBytes) throw new RequestError(413, `The result is larger than ${maxUploadBytes} bytes`);
      const manifestHash = hashManifest(manifest);
      await store.write((sql) => createResult(sql, { manifestHash, jobId, operator, manifest }));
      return { uploadUrl: await storage.createUploadUrl(resultPath(manifestHash)) };
    },

    verify: async (operator, jobId, body) => {
      const { manifestHash } = parseJson(verifySchema, body);
      const result = await store.read((sql) => readResult(sql, { manifestHash, jobId, operator }));
      if (!result) throw new RequestError(404, "Unknown result");
      if (result.verified) return;
      await checkFile(resultPath(manifestHash), result.manifest);
      await store.write((sql) => markResultVerified(sql, manifestHash));
    },

    read: async (jobId) => {
      const result = await store.read((sql) => readReceiptResult(sql, jobId));
      return result && { manifest: result.manifest, downloadUrl: await storage.createDownloadUrl(resultPath(result.manifestHash)) };
    },

    removeExpired: async () => {
      const expired = await store.read(listExpiredResults);
      if (expired.length === 0) return 0;
      // The rows go last, so a failed deletion is tried again.
      await storage.remove(expired.map(resultPath));
      await store.write((sql) => deleteResults(sql, expired));
      return expired.length;
    },
  };
}
