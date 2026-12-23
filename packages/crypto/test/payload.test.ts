import assert from "node:assert/strict";
import test from "node:test";
import type { InputBinding, PayloadManifest } from "@shards256/types";
import {
  CHUNK_BYTES,
  exportResultKey,
  generateEncryptionKeyPair,
  hashManifest,
  importResultKey,
  openPayload,
  sealPayload,
} from "../src/index.ts";

const node = generateEncryptionKeyPair();
const client = generateEncryptionKeyPair();
const binding: InputBinding = {
  purpose: "input",
  chainId: 46630,
  jobMarket: `0x${"11".repeat(20)}`,
  poolId: `0x${"22".repeat(32)}`,
  template: "general-inference",
  client: `0x${"33".repeat(20)}`,
  resultPublicKey: client.publicKey,
};

const randomBlob = (length: number): Blob => {
  const data = new Uint8Array(length);
  for (let i = 0; i < length; i += 65_536) crypto.getRandomValues(data.subarray(i, i + 65_536));
  return new Blob([data]);
};

async function seal(source: Blob): Promise<{ ciphertext: Blob; manifest: PayloadManifest }> {
  const parts: Blob[] = [];
  const manifest = await sealPayload({
    source,
    recipientPublicKey: node.publicKey,
    binding,
    write: (chunk) => void parts.push(new Blob([chunk])),
  });
  return { ciphertext: new Blob(parts), manifest };
}

async function open(ciphertext: Blob, manifest: PayloadManifest, expected = hashManifest(manifest), secretKey = node.secretKey): Promise<Blob> {
  const parts: Blob[] = [];
  await openPayload({
    ciphertext,
    manifest,
    expectedManifestHash: expected,
    recipientSecretKey: secretKey,
    write: (chunk) => void parts.push(new Blob([chunk])),
  });
  return new Blob(parts);
}

test("a payload opens for the recipient, at every chunk boundary", async () => {
  for (const length of [0, 1, CHUNK_BYTES - 1, CHUNK_BYTES, CHUNK_BYTES + 1, 3 * CHUNK_BYTES + 5]) {
    const source = randomBlob(length);
    const { ciphertext, manifest } = await seal(source);
    assert.deepEqual(await (await open(ciphertext, manifest)).bytes(), await source.bytes(), `${length} bytes`);
  }
});

test("a changed payload does not open", async () => {
  const { ciphertext, manifest } = await seal(randomBlob(2 * CHUNK_BYTES + 10));
  const recorded = hashManifest(manifest);
  const sealed = CHUNK_BYTES + 16;

  // The API swaps the result key, or any other field.
  const swapped = { ...manifest, binding: { ...binding, resultPublicKey: node.publicKey } };
  await assert.rejects(open(ciphertext, swapped, recorded), /recorded hash/);
  // Even if the recorded hash matched, the binding is authenticated by the encryption itself.
  await assert.rejects(open(ciphertext, swapped));
  await assert.rejects(open(ciphertext, manifest, recorded, client.secretKey), /another key/);

  const reordered = new Blob([ciphertext.slice(sealed, 2 * sealed), ciphertext.slice(0, sealed), ciphertext.slice(2 * sealed)]);
  await assert.rejects(open(reordered, manifest));
  await assert.rejects(open(ciphertext.slice(0, 2 * sealed), manifest), /unexpected size/);
  await assert.rejects(open(ciphertext.slice(0, 2 * sealed), { ...manifest, plaintextBytes: 2 * CHUNK_BYTES }));
});

test("a result key backup opens only with its passphrase", async () => {
  const backup = await exportResultKey(client, "correct horse battery");
  assert.deepEqual(await importResultKey(JSON.parse(JSON.stringify(backup)), "correct horse battery"), client);
  await assert.rejects(importResultKey(backup, "wrong horse battery"));
  await assert.rejects(importResultKey({ ...backup, publicKey: node.publicKey }, "correct horse battery"));
  await assert.rejects(exportResultKey(client, "short"), /at least 12/);
});
