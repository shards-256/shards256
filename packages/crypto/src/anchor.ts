import { bytesToHex, concatHex, hexToBytes, hexToBigInt, isHex, numberToHex, size, slice, stringToHex, type Hex } from "viem";
import { equalHex, sha256Hex } from "./bytes.ts";

const MARKER = concatHex([stringToHex("S256"), "0x01"]);
const ANCHOR_BYTES = 77;

export interface EpochAnchor {
  epoch: number;
  receiptRoot: Hex;
  /** SHA-256 of the protocol's ML-DSA signature over the epoch. */
  signatureDigest: Hex;
}

/** Data of the epoch's OP_RETURN output: marker, version, epoch number, receipt root, signature digest. 77 bytes. */
export function encodeAnchor(epoch: number, receiptRoot: Hex, mldsaSignature: Hex): Hex {
  if (size(receiptRoot) !== 32) throw new Error("The receipt root must be a bytes32 value");
  return concatHex([MARKER, numberToHex(epoch, { size: 8 }), receiptRoot, sha256Hex(mldsaSignature)]);
}

/** Null when the data is not a SHARDS256 anchor. */
export function decodeAnchor(data: Hex): EpochAnchor | null {
  if (!isHex(data) || size(data) !== ANCHOR_BYTES || !equalHex(slice(data, 0, 5), MARKER)) return null;
  const epoch = hexToBigInt(slice(data, 5, 13));
  if (epoch > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return { epoch: Number(epoch), receiptRoot: slice(data, 13, 45), signatureDigest: slice(data, 45, 77) };
}

/** Data pushed by an OP_RETURN script holding a single push of up to 80 bytes, or null for any other script. */
export function readOpReturn(script: Hex): Hex | null {
  const bytes = hexToBytes(script);
  if (bytes[0] !== 0x6a) return null;
  const [length, start] = bytes[1] === 0x4c ? [bytes[2], 3] : [bytes[1], 2];
  if (length === undefined || (start === 2 && length > 0x4b) || bytes.length !== start + length) return null;
  return bytesToHex(bytes.slice(start));
}
