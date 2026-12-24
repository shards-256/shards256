import { createHash } from "node:crypto";
import { ciphertextBytes, equalHex } from "@shards256/crypto";
import type { Hex, PayloadManifest } from "@shards256/types";
import { RequestError } from "./http.ts";

const REQUEST_TIMEOUT_MS = 15_000;
/** A whole file has to pass within this time. */
const DOWNLOAD_TIMEOUT_MS = 5 * 60_000;
/** Time to start a download. One that has started may take longer. */
const DOWNLOAD_URL_SECONDS = 5 * 60;
const NOT_FOUND = 404;

export interface StorageOptions {
  /** Origin of the Supabase project. */
  url: string;
  secretKey: string;
  bucket: string;
}

export interface FileStorage {
  /** URL that accepts one PUT of this file, for the two hours that Supabase allows. It cannot replace an existing file. */
  createUploadUrl: (path: string) => Promise<string>;
  /** URL that reads this file, for five minutes. */
  createDownloadUrl: (path: string) => Promise<string>;
  /** Null when the file does not exist. */
  read: (path: string) => Promise<ReadableStream<Uint8Array> | null>;
  /** Deleting a file that does not exist is not an error. */
  remove: (paths: readonly string[]) => Promise<void>;
}

/** The few calls of the Supabase Storage HTTP API that the uploads need. */
export function connectStorage({ url, secretKey, bucket }: StorageOptions): FileStorage {
  const base = `${url}/storage/v1`;
  const request = (path: string, timeoutMs: number, init: RequestInit = {}): Promise<Response> =>
    fetch(`${base}${path}`, {
      ...init,
      headers: { apikey: secretKey, authorization: `Bearer ${secretKey}`, ...init.headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
  const sendJson = (path: string, method: "POST" | "DELETE", body: unknown): Promise<Response> =>
    request(path, REQUEST_TIMEOUT_MS, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  /** The answer of Supabase names the bucket and the reason, never the key. */
  const fail = async (action: string, response: Response): Promise<never> => {
    throw new Error(`Storage could not ${action}: ${response.status} ${await response.text()}`);
  };

  return {
    createUploadUrl: async (path) => {
      const response = await sendJson(`/object/upload/sign/${bucket}/${path}`, "POST", {});
      if (!response.ok) return fail("sign an upload", response);
      const signed = (await response.json()) as { url: string };
      return `${base}${signed.url}`;
    },
    createDownloadUrl: async (path) => {
      const response = await sendJson(`/object/sign/${bucket}/${path}`, "POST", { expiresIn: DOWNLOAD_URL_SECONDS });
      if (!response.ok) return fail("sign a download", response);
      const signed = (await response.json()) as { signedURL: string };
      return `${base}${signed.signedURL}`;
    },
    read: async (path) => {
      const response = await request(`/object/authenticated/${bucket}/${path}`, DOWNLOAD_TIMEOUT_MS);
      if (response.ok && response.body) return response.body;
      // Supabase answers 400 for a missing file and puts the real status in the body.
      const { statusCode, message } = (await response.json().catch(() => ({}))) as { statusCode?: string; message?: string };
      if (response.status === NOT_FOUND || Number(statusCode) === NOT_FOUND) return null;
      throw new Error(`Storage could not read a file: ${response.status} ${message}`);
    },
    remove: async (paths) => {
      const response = await sendJson(`/object/${bucket}`, "DELETE", { prefixes: paths });
      if (!response.ok) return fail("delete files", response);
    },
  };
}

/** Hash of a stored file, or null when it is longer than expected. Only one chunk is in memory at a time. */
async function hashFile(file: ReadableStream<Uint8Array>, expectedBytes: number): Promise<Hex | null> {
  const hash = createHash("sha256");
  let length = 0;
  for await (const chunk of file) {
    length += chunk.length;
    // Leaving the loop also cancels the download.
    if (length > expectedBytes) return null;
    hash.update(chunk);
  }
  return `0x${hash.digest("hex")}`;
}

/** Compares a stored file with its manifest. Throws a RequestError, and deletes the file, when they differ. */
export type FileCheck = (path: string, manifest: PayloadManifest) => Promise<void>;

export function createFileCheck(storage: FileStorage): FileCheck {
  /** Files being read now. Repeating the call must not start the same download many times. */
  const reading = new Set<string>();

  async function compare(path: string, manifest: PayloadManifest): Promise<void> {
    const file = await storage.read(path);
    if (!file) throw new RequestError(409, "The file has not been uploaded yet");
    const actual = await hashFile(file, ciphertextBytes(manifest.plaintextBytes));
    if (actual === null || !equalHex(actual, manifest.ciphertextHash)) {
      await storage.remove([path]);
      throw new RequestError(422, "The uploaded file does not match its manifest, so it was deleted");
    }
  }

  return async (path, manifest) => {
    if (reading.has(path)) throw new RequestError(409, "This file is being checked already");
    reading.add(path);
    try {
      await compare(path, manifest);
    } finally {
      reading.delete(path);
    }
  };
}
