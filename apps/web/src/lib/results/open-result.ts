import type { Hex, PayloadDownload } from "@shards256/types";

export interface OpenRequest {
  jobId: string;
  keyFile: File;
  passphrase: string;
  download: PayloadDownload;
  /** From a receipt whose signatures were checked in this browser. */
  outputHash: Hex;
}

export type OpenError = "keyFile" | "otherKey" | "passphrase" | "download" | "damaged";
export type OpenResponse = { ok: true; result: Blob } | { ok: false; error: OpenError };

/** Downloads and decrypts a job result in a Web Worker. The secret key never leaves the worker. */
export function openResult(request: OpenRequest): Promise<OpenResponse> {
  const worker = new Worker(new URL("./open.worker.ts", import.meta.url), { type: "module" });
  return new Promise<OpenResponse>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<OpenResponse>) => resolve(data);
    worker.onerror = () => reject(new Error("The decryption worker could not start"));
    worker.postMessage(request);
  }).finally(() => worker.terminate());
}
