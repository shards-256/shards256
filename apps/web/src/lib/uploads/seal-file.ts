import type { Hex, InputBinding, PayloadManifest } from "@shards256/types";

export interface SealRequest {
  source: File;
  recipientPublicKey: Hex;
  binding: InputBinding;
}

export interface SealedFile {
  manifest: PayloadManifest;
  ciphertext: Blob;
}

export type SealResponse = { ok: true; sealed: SealedFile } | { ok: false };

/** Encrypts a file for one node in a Web Worker. */
export function sealFile(request: SealRequest): Promise<SealedFile> {
  const worker = new Worker(new URL("./seal.worker.ts", import.meta.url), { type: "module" });
  return new Promise<SealedFile>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<SealResponse>) => (data.ok ? resolve(data.sealed) : reject(new Error("The file could not be encrypted")));
    worker.onerror = () => reject(new Error("The encryption worker could not start"));
    worker.postMessage(request);
  }).finally(() => worker.terminate());
}
