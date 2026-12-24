import type { SealedSecret } from "@shards256/types";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { bytesToHex, hexToBytes } from "viem";
import { randomBytes, toBufferSource } from "./bytes.ts";

/** Part of the version 1 file formats: 128 MiB of memory for every passphrase guess. */
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, dkLen: 32 } as const;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export const MIN_PASSPHRASE_LENGTH = 12;

async function deriveKey(passphrase: string, salt: Uint8Array, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const raw = await scryptAsync(passphrase.normalize("NFKC"), salt, SCRYPT);
  const key = await crypto.subtle.importKey("raw", toBufferSource(raw), "AES-GCM", false, [usage]);
  raw.fill(0);
  return key;
}

const parameters = (iv: Uint8Array, publicPart: Uint8Array) => ({
  name: "AES-GCM",
  iv: toBufferSource(iv),
  additionalData: toBufferSource(publicPart),
});

/** Encrypts a secret under a passphrase. `publicPart` stays readable, but cannot be changed without notice. */
export async function sealWithPassphrase(secret: Uint8Array, publicPart: Uint8Array, passphrase: string): Promise<SealedSecret> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) throw new Error(`Passphrase must have at least ${MIN_PASSPHRASE_LENGTH} characters`);
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveKey(passphrase, salt, "encrypt");
  const ciphertext = await crypto.subtle.encrypt(parameters(iv, publicPart), key, toBufferSource(secret));
  return { salt: bytesToHex(salt), iv: bytesToHex(iv), ciphertext: bytesToHex(new Uint8Array(ciphertext)) };
}

/** Throws when the passphrase is wrong or either part was changed. */
export async function openWithPassphrase(sealed: SealedSecret, publicPart: Uint8Array, passphrase: string): Promise<Uint8Array> {
  const key = await deriveKey(passphrase, hexToBytes(sealed.salt), "decrypt");
  const parametersOfFile = parameters(hexToBytes(sealed.iv), publicPart);
  return new Uint8Array(await crypto.subtle.decrypt(parametersOfFile, key, toBufferSource(hexToBytes(sealed.ciphertext))));
}
