import { sealPayload } from "@shards256/crypto";
import type { SealRequest, SealResponse } from "./seal-file";

/** Encrypts one file outside the page's own thread, so the page keeps responding. */
self.onmessage = async ({ data }: MessageEvent<SealRequest>) => {
  let response: SealResponse;
  try {
    // The browser may keep blobs on disk, unlike arrays.
    const chunks: Blob[] = [];
    const manifest = await sealPayload({ ...data, write: (chunk) => void chunks.push(new Blob([chunk])) });
    response = { ok: true, sealed: { manifest, ciphertext: new Blob(chunks) } };
  } catch {
    response = { ok: false };
  }
  self.postMessage(response);
};
