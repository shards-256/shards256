import { equalHex, importResultKey, openPayload, sha256Hex, type EncryptionKeyPair } from "@shards256/crypto";
import type { ResultKeyBackup } from "@shards256/types";
import type { OpenRequest, OpenResponse } from "./open-result";

async function readBackup(file: File): Promise<{ backup: ResultKeyBackup; keyHash: string } | null> {
  try {
    const backup = JSON.parse(await file.text()) as ResultKeyBackup;
    return backup.format === "shards256-result-key" ? { backup, keyHash: sha256Hex(backup.publicKey) } : null;
  } catch {
    return null;
  }
}

async function open({ jobId, keyFile, passphrase, download, outputHash }: OpenRequest): Promise<OpenResponse> {
  const { manifest, downloadUrl } = download;
  const key = await readBackup(keyFile);
  if (!key) return { ok: false, error: "keyFile" };
  if (!equalHex(key.keyHash as `0x${string}`, manifest.recipientKeyHash)) return { ok: false, error: "otherKey" };

  let keyPair: EncryptionKeyPair;
  try {
    keyPair = await importResultKey(key.backup, passphrase);
  } catch {
    return { ok: false, error: "passphrase" };
  }

  try {
    const response = await fetch(downloadUrl).catch(() => null);
    const ciphertext = response?.ok ? await response.blob().catch(() => null) : null;
    if (!ciphertext) return { ok: false, error: "download" };

    const chunks: Blob[] = [];
    try {
      if (manifest.binding.purpose !== "result" || !equalHex(manifest.binding.jobId, jobId as `0x${string}`)) throw new Error("Result of another job");
      await openPayload({
        ciphertext,
        manifest,
        expectedManifestHash: outputHash,
        recipientSecretKey: keyPair.secretKey,
        write: (chunk) => void chunks.push(new Blob([chunk])),
      });
    } catch {
      // The chunks before the bad one are dropped with this response.
      return { ok: false, error: "damaged" };
    }
    return { ok: true, result: new Blob(chunks) };
  } finally {
    keyPair.secretKey.fill(0);
  }
}

self.onmessage = async ({ data }: MessageEvent<OpenRequest>) => {
  self.postMessage(await open(data));
};
