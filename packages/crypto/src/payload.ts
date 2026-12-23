import type { PayloadBinding, PayloadManifest } from "@shards256/types";
import { sha256 } from "@noble/hashes/sha2.js";
import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import { equalHex, randomBytes, sha256Hex, toBufferSource } from "./bytes.ts";
import { hashManifest, hashPayloadHeader, type PayloadHeader } from "./manifest.ts";

/** Plaintext bytes per chunk. Part of the version 1 format. */
export const CHUNK_BYTES = 1024 * 1024;

const DATA_KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const COUNTER_OFFSET = 7;
const WRAP_INFO = new TextEncoder().encode("shards256/payload-key-wrap/v1");

type ChunkSink = (chunk: Uint8Array<ArrayBuffer>) => void | Promise<void>;

const chunkCount = (plaintextBytes: number): number => Math.max(1, Math.ceil(plaintextBytes / CHUNK_BYTES));

export const ciphertextBytes = (plaintextBytes: number): number => plaintextBytes + chunkCount(plaintextBytes) * TAG_BYTES;

/**
 * Nonce of one chunk: an 11-byte counter and a last-chunk flag, as in the STREAM construction. The data
 * key is never reused, so a counter is safe. Reordered, dropped or truncated chunks fail to decrypt.
 */
function chunkIv(index: number, last: boolean): Uint8Array<ArrayBuffer> {
  const iv = new Uint8Array(IV_BYTES);
  new DataView(iv.buffer).setUint32(COUNTER_OFFSET, index);
  iv[IV_BYTES - 1] = last ? 1 : 0;
  return iv;
}

async function deriveWrappingKey(sharedSecret: Uint8Array, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", toBufferSource(sharedSecret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: WRAP_INFO },
    material,
    { name: "AES-GCM", length: DATA_KEY_BYTES * 8 },
    false,
    [usage],
  );
}

const importDataKey = (raw: Uint8Array<ArrayBuffer>, usage: "encrypt" | "decrypt"): Promise<CryptoKey> =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, [usage]);

const readSlice = async (source: Blob, start: number, end: number): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(await source.slice(start, end).arrayBuffer());

/**
 * Encrypts a payload for one recipient: AES-256-GCM in 1 MiB chunks, with the data key wrapped through
 * hybrid ML-KEM-768 + X25519. Only one chunk is held in memory; each encrypted chunk goes to `write` in order.
 */
export async function sealPayload(options: {
  source: Blob;
  recipientPublicKey: Hex;
  binding: PayloadBinding;
  write: ChunkSink;
}): Promise<PayloadManifest> {
  const { source, recipientPublicKey, binding, write } = options;
  const { cipherText, sharedSecret } = ml_kem768_x25519.encapsulate(hexToBytes(recipientPublicKey));
  const header: PayloadHeader = {
    version: 1,
    binding,
    recipientKeyHash: sha256Hex(recipientPublicKey),
    kemCiphertext: bytesToHex(cipherText),
    plaintextBytes: source.size,
  };
  const additionalData = toBufferSource(hexToBytes(hashPayloadHeader(header)));

  const rawKey = randomBytes(DATA_KEY_BYTES);
  const wrapIv = randomBytes(IV_BYTES);
  const wrappingKey = await deriveWrappingKey(sharedSecret, "encrypt");
  const wrappedKey = await crypto.subtle.encrypt({ name: "AES-GCM", iv: wrapIv, additionalData }, wrappingKey, rawKey);
  const dataKey = await importDataKey(rawKey, "encrypt");
  sharedSecret.fill(0);
  rawKey.fill(0);

  const hash = sha256.create();
  const chunks = chunkCount(source.size);
  for (let index = 0; index < chunks; index += 1) {
    const plaintext = await readSlice(source, index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES);
    const iv = chunkIv(index, index === chunks - 1);
    const chunk = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, dataKey, plaintext));
    hash.update(chunk);
    await write(chunk);
  }

  return {
    ...header,
    wrapIv: bytesToHex(wrapIv),
    wrappedKey: bytesToHex(new Uint8Array(wrappedKey)),
    ciphertextHash: bytesToHex(hash.digest()),
  };
}

/**
 * Decrypts a payload. `expectedManifestHash` must come from a trusted source: the chain for a job input,
 * a verified receipt for a result. Chunks reach `write` before the last one is checked, so the caller
 * must discard everything written when this throws.
 */
export async function openPayload(options: {
  ciphertext: Blob;
  manifest: PayloadManifest;
  expectedManifestHash: Hex;
  recipientSecretKey: Uint8Array;
  write: ChunkSink;
}): Promise<void> {
  const { ciphertext, manifest, expectedManifestHash, recipientSecretKey, write } = options;
  if (!equalHex(hashManifest(manifest), expectedManifestHash)) throw new Error("Payload manifest does not match its recorded hash");
  if (ciphertext.size !== ciphertextBytes(manifest.plaintextBytes)) throw new Error("Payload has an unexpected size");

  const recipientPublicKey = ml_kem768_x25519.getPublicKey(recipientSecretKey);
  if (!equalHex(sha256Hex(recipientPublicKey), manifest.recipientKeyHash)) throw new Error("Payload was encrypted to another key");

  const additionalData = toBufferSource(hexToBytes(hashPayloadHeader(manifest)));
  const sharedSecret = ml_kem768_x25519.decapsulate(hexToBytes(manifest.kemCiphertext), recipientSecretKey);
  const wrappingKey = await deriveWrappingKey(sharedSecret, "decrypt");
  const rawKey = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: toBufferSource(hexToBytes(manifest.wrapIv)), additionalData },
      wrappingKey,
      toBufferSource(hexToBytes(manifest.wrappedKey)),
    ),
  );
  const dataKey = await importDataKey(rawKey, "decrypt");
  sharedSecret.fill(0);
  rawKey.fill(0);

  const hash = sha256.create();
  const chunks = chunkCount(manifest.plaintextBytes);
  const sealedChunkBytes = CHUNK_BYTES + TAG_BYTES;
  for (let index = 0; index < chunks; index += 1) {
    const chunk = await readSlice(ciphertext, index * sealedChunkBytes, (index + 1) * sealedChunkBytes);
    hash.update(chunk);
    const iv = chunkIv(index, index === chunks - 1);
    await write(new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData }, dataKey, chunk)));
  }
  if (!equalHex(bytesToHex(hash.digest()), manifest.ciphertextHash)) throw new Error("Payload does not match its ciphertext hash");
}

