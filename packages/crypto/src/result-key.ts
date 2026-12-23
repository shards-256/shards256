import type { ResultKeyBackup } from "@shards256/types";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import { equalHex, randomBytes, toBufferSource } from "./bytes.ts";

/** Part of the version 1 backup format: 128 MiB of memory for every passphrase guess. */
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, dkLen: 32 } as const;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export const MIN_PASSPHRASE_LENGTH = 12;

export interface EncryptionKeyPair {
  publicKey: Hex;
  secretKey: Uint8Array;
}

/**
 * Random hybrid ML-KEM-768 + X25519 key pair. It is never derived from a wallet signature: whoever breaks
 * the wallet key later could sign again and rebuild it.
 */
export function generateEncryptionKeyPair(): EncryptionKeyPair {
  const { publicKey, secretKey } = ml_kem768_x25519.keygen();
  return { publicKey: bytesToHex(publicKey), secretKey };
}

async function deriveBackupKey(passphrase: string, salt: Uint8Array, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const raw = await scryptAsync(passphrase.normalize("NFKC"), salt, SCRYPT);
  const key = await crypto.subtle.importKey("raw", toBufferSource(raw), "AES-GCM", false, [usage]);
  raw.fill(0);
  return key;
}

const backupParameters = (iv: Uint8Array, publicKey: Hex) => ({
  name: "AES-GCM",
  iv: toBufferSource(iv),
  additionalData: toBufferSource(hexToBytes(publicKey)),
});

/** Encrypts the secret key under a passphrase, for a file the user keeps. */
export async function exportResultKey(keyPair: EncryptionKeyPair, passphrase: string): Promise<ResultKeyBackup> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) throw new Error(`Passphrase must have at least ${MIN_PASSPHRASE_LENGTH} characters`);
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveBackupKey(passphrase, salt, "encrypt");
  const ciphertext = await crypto.subtle.encrypt(
    backupParameters(iv, keyPair.publicKey),
    key,
    toBufferSource(keyPair.secretKey),
  );
  return {
    format: "shards256-result-key",
    version: 1,
    publicKey: keyPair.publicKey,
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    ciphertext: bytesToHex(new Uint8Array(ciphertext)),
  };
}

/** Opens a backup file. Throws when the passphrase is wrong or the file was changed. */
export async function importResultKey(backup: ResultKeyBackup, passphrase: string): Promise<EncryptionKeyPair> {
  if (backup.format !== "shards256-result-key" || backup.version !== 1) throw new Error("Unsupported result key backup");
  const key = await deriveBackupKey(passphrase, hexToBytes(backup.salt), "decrypt");
  const secretKey = new Uint8Array(
    await crypto.subtle.decrypt(
      backupParameters(hexToBytes(backup.iv), backup.publicKey),
      key,
      toBufferSource(hexToBytes(backup.ciphertext)),
    ),
  );
  const publicKey = bytesToHex(ml_kem768_x25519.getPublicKey(secretKey));
  if (!equalHex(publicKey, backup.publicKey)) throw new Error("Result key backup is inconsistent");
  return { publicKey, secretKey };
}
