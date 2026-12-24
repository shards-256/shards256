import type { ResultKeyBackup } from "@shards256/types";
import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import { equalHex } from "./bytes.ts";
import { openWithPassphrase, sealWithPassphrase } from "./passphrase.ts";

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

export const encryptionPublicKey = (secretKey: Uint8Array): Hex => bytesToHex(ml_kem768_x25519.getPublicKey(secretKey));

/** Encrypts the secret key under a passphrase, for a file the user keeps. */
export async function exportResultKey(keyPair: EncryptionKeyPair, passphrase: string): Promise<ResultKeyBackup> {
  const sealed = await sealWithPassphrase(keyPair.secretKey, hexToBytes(keyPair.publicKey), passphrase);
  return { format: "shards256-result-key", version: 1, publicKey: keyPair.publicKey, ...sealed };
}

/** Opens a backup file. Throws when the passphrase is wrong or the file was changed. */
export async function importResultKey(backup: ResultKeyBackup, passphrase: string): Promise<EncryptionKeyPair> {
  if (backup.format !== "shards256-result-key" || backup.version !== 1) throw new Error("Unsupported result key backup");
  const secretKey = await openWithPassphrase(backup, hexToBytes(backup.publicKey), passphrase);
  const publicKey = encryptionPublicKey(secretKey);
  if (!equalHex(publicKey, backup.publicKey)) throw new Error("Result key backup is inconsistent");
  return { publicKey, secretKey };
}
