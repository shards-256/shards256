import type { HybridSignature } from "@shards256/types";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { bytesToHex, hexToBytes, hexToBigInt, recoverAddress, size, slice, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAddress, sign } from "viem/accounts";
import { equalHex } from "./bytes.ts";

const ECDSA_SIGNATURE_BYTES = 65;
/** Half the secp256k1 order. Solidity verifiers reject a larger s, so this one does too. */
const MAX_S = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;

export interface MldsaKeyPair {
  publicKey: Hex;
  secretKey: Uint8Array;
}

export interface HybridSigningKey {
  mldsaSecretKey: Uint8Array;
  ecdsaPrivateKey: Hex;
}

export interface HybridPublicKey {
  mldsaPublicKey: Hex;
  ecdsaAddress: Address;
}

export interface HybridVerification {
  mldsaValid: boolean;
  ecdsaValid: boolean;
}

/** ML-DSA-44 (FIPS 204) key pair. Pass a 32-byte seed only to restore a stored key. */
export function generateMldsaKeyPair(seed?: Uint8Array): MldsaKeyPair {
  const { publicKey, secretKey } = ml_dsa44.keygen(seed);
  return { publicKey: bytesToHex(publicKey), secretKey };
}

export const signMldsa = (message: Uint8Array, secretKey: Uint8Array): Hex => bytesToHex(ml_dsa44.sign(message, secretKey));

/** False for malformed input, so a bad signature from outside never throws. */
export function verifyMldsa(signature: Hex, message: Uint8Array, publicKey: Hex): boolean {
  try {
    return ml_dsa44.verify(hexToBytes(signature), message, hexToBytes(publicKey));
  } catch {
    return false;
  }
}

export function generateHybridKey(): { signingKey: HybridSigningKey; publicKey: HybridPublicKey } {
  const mldsa = generateMldsaKeyPair();
  const ecdsaPrivateKey = generatePrivateKey();
  return {
    signingKey: { mldsaSecretKey: mldsa.secretKey, ecdsaPrivateKey },
    publicKey: { mldsaPublicKey: mldsa.publicKey, ecdsaAddress: privateKeyToAddress(ecdsaPrivateKey) },
  };
}

/** Signs one domain-separated digest with ML-DSA-44 and with ECDSA (r, s, v, as ecrecover expects). */
export async function signHybrid(digest: Hex, key: HybridSigningKey): Promise<HybridSignature> {
  return {
    mldsa: signMldsa(hexToBytes(digest), key.mldsaSecretKey),
    ecdsa: await sign({ hash: digest, privateKey: key.ecdsaPrivateKey, to: "hex" }),
  };
}

async function verifyEcdsa(signature: Hex, digest: Hex, address: Address): Promise<boolean> {
  try {
    if (size(signature) !== ECDSA_SIGNATURE_BYTES || hexToBigInt(slice(signature, 32, 64)) > MAX_S) return false;
    return equalHex(await recoverAddress({ hash: digest, signature }), address);
  } catch {
    return false;
  }
}

/** Checks both signatures. A caller must accept only when both are valid; see `isHybridValid`. */
export async function verifyHybrid(signature: HybridSignature, digest: Hex, key: HybridPublicKey): Promise<HybridVerification> {
  return {
    mldsaValid: verifyMldsa(signature.mldsa, hexToBytes(digest), key.mldsaPublicKey),
    ecdsaValid: await verifyEcdsa(signature.ecdsa, digest, key.ecdsaAddress),
  };
}

export const isHybridValid = ({ mldsaValid, ecdsaValid }: HybridVerification): boolean => mldsaValid && ecdsaValid;
