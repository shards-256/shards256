import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, stringToHex, type Hex } from "viem";

export const concatBytes = (...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
};

export const randomBytes = (length: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(length));

/** Web Crypto accepts views over a plain ArrayBuffer only, so other views are copied. */
export const toBufferSource = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(bytes);

export const sha256Hex = (data: Uint8Array | Hex): Hex =>
  bytesToHex(sha256(typeof data === "string" ? hexToBytes(data) : data));

/** Domain label as bytes32, the first field of every hashed structure. */
export const domainTag = (label: string): Hex => stringToHex(label, { size: 32 });

export const equalHex = (a: Hex, b: Hex): boolean => a.toLowerCase() === b.toLowerCase();
