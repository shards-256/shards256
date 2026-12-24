import { hashManifest } from "@shards256/crypto";
import type { Hex, UploadRequest, UploadTicket, VerifiedUpload } from "@shards256/types";
import { networkConfig } from "@/config/network";
import type { SealedFile } from "./seal-file";

const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;

export class UploadError extends Error {
  override name = "UploadError";
  readonly reason: "limit" | "poolClosed" | "failed";
  constructor(reason: UploadError["reason"]) {
    super(`Upload stopped: ${reason}`);
    this.reason = reason;
  }
}

const post = (path: string, body?: UploadRequest): Promise<Response> =>
  fetch(`${networkConfig.apiUrl}${path}`, {
    method: "POST",
    ...(body && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });

/** Sends the ciphertext straight to storage. Returns its address once the API has checked the stored file. */
export async function uploadFile({ manifest, ciphertext }: SealedFile, signature: Hex): Promise<string> {
  const request = await post("/uploads", { manifest, signature });
  if (!request.ok) {
    throw new UploadError(request.status === HTTP_TOO_MANY ? "limit" : request.status === HTTP_CONFLICT ? "poolClosed" : "failed");
  }
  const { uploadUrl } = (await request.json()) as UploadTicket;

  const stored = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: ciphertext });
  if (!stored.ok) throw new UploadError("failed");

  const verified = await post(`/uploads/${hashManifest(manifest)}/verify`);
  if (!verified.ok) throw new UploadError("failed");
  return ((await verified.json()) as VerifiedUpload).uri;
}
