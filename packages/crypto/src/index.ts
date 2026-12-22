import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { bytesToHex, hexToBytes, type Hex } from "viem";

const AES_KEY_BITS = 256;
const IV_BYTES = 12;
const WRAP_INFO = new TextEncoder().encode("shard256/job-key-wrap/v1");

export interface EncryptedPayloadBytes {
  /** AES-256-GCM ciphertext of the payload. */
  ciphertext: Uint8Array;
  iv: Uint8Array;
  /** Hybrid ML-KEM-768 + X25519 encapsulation the node's enclave uses to recover the wrapping key. */
  kemCiphertext: Uint8Array;
  /** The payload's AES key, encrypted under a key derived from the hybrid shared secret. */
  wrappedKey: Uint8Array;
  wrapIv: Uint8Array;
  /** SHA-256 of the ciphertext, recorded on-chain with the job. */
  payloadHash: Hex;
}

const randomBytes = (length: number): Uint8Array => crypto.getRandomValues(new Uint8Array(length));

export const sha256Hex = async (bytes: Uint8Array): Promise<Hex> =>
  bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes))));

/**
 * True when a node's published public key matches the hash it registered in OperatorRegistry.
 * Only the hash lives on-chain; the full key is served off-chain and must be checked before use.
 */
export async function matchesRegisteredKey(publicKey: string, registeredHash: string): Promise<boolean> {
  return (await sha256Hex(hexToBytes(publicKey as Hex))).toLowerCase() === registeredHash.toLowerCase();
}

async function deriveWrappingKey(sharedSecret: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new Uint8Array(sharedSecret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: WRAP_INFO },
    material,
    { name: "AES-GCM", length: AES_KEY_BITS },
    false,
    ["encrypt"],
  );
}

/**
 * Encrypts raw bytes for one node using AES-256-GCM, with the data key sealed through
 * hybrid ML-KEM-768 + X25519 to the node's public key.
 */
export async function encryptBytesForNode(plaintext: ArrayBuffer | Uint8Array, nodePublicKey: string): Promise<EncryptedPayloadBytes> {
  const dataKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: AES_KEY_BITS }, true, ["encrypt"]);
  const iv = randomBytes(IV_BYTES);
  const inputBuffer = plaintext instanceof Uint8Array ? new Uint8Array(plaintext) : new Uint8Array(plaintext);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: new Uint8Array(iv) }, dataKey, inputBuffer),
  );

  const { cipherText: kemCiphertext, sharedSecret } = ml_kem768_x25519.encapsulate(hexToBytes(nodePublicKey as Hex));
  const wrapIv = randomBytes(IV_BYTES);
  const rawDataKey = await crypto.subtle.exportKey("raw", dataKey);
  const wrappedKey = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: new Uint8Array(wrapIv) }, await deriveWrappingKey(sharedSecret), rawDataKey),
  );
  sharedSecret.fill(0);

  return { ciphertext, iv, kemCiphertext, wrappedKey, wrapIv, payloadHash: await sha256Hex(ciphertext) };
}

/** Message the client signs to derive its result key. Same wallet and chain, same key: nothing is stored. */
export const resultKeyMessage = (chainId: number): string =>
  `SHARD256 result key\nChain: ${chainId}\nSigning this is free. It creates the key your job results are encrypted to.`;

/**
 * Derives the client's hybrid ML-KEM-768 + X25519 key pair from a wallet signature. The node encrypts
 * results to the public key; the secret key can be re-derived later by signing the same message.
 */
export async function deriveResultKey(signature: Hex): Promise<{ publicKey: Hex }> {
  const seed = hexToBytes(await sha256Hex(hexToBytes(signature)));
  const { publicKey, secretKey } = ml_kem768_x25519.keygen(seed);
  secretKey.fill(0);
  seed.fill(0);
  return { publicKey: bytesToHex(publicKey) };
}
