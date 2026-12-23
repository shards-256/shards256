import { shake128, shake256 } from "@noble/hashes/sha3.js";
import { bytesToHex, encodeAbiParameters, hexToBytes, type Hex } from "viem";
import { concatBytes } from "./bytes.ts";

/**
 * Expands an ML-DSA-44 public key into the form ZKNOX_dilithium.setKey stores onchain, so the contract does not
 * repeat this work for every signature: ExpandA(rho), NTT(t1 * 2^13) and SHAKE256(publicKey). See FIPS 204.
 */
const Q = 8380417;
const N = 256;
const ROWS = 4;
const COLUMNS = 4;
const DROPPED_BITS = 13;
const ROOT_OF_UNITY = 1753;
const RHO_BYTES = 32;
const T1_COEFFICIENT_BITS = 10;
const T1_POLYNOMIAL_BYTES = (N * T1_COEFFICIENT_BITS) / 8;
const PUBLIC_KEY_BYTES = RHO_BYTES + ROWS * T1_POLYNOMIAL_BYTES;
const SHAKE128_BLOCK_BYTES = 168;
const COEFFICIENTS_PER_WORD = 8;

const range = (length: number): number[] => Array.from({ length }, (_, index) => index);

// Products stay below 2^46, so plain numbers are exact.
const multiply = (a: number, b: number): number => (a * b) % Q;

const reverseBits = (value: number): number =>
  range(8).reduce((result, bit) => result | (((value >> bit) & 1) << (7 - bit)), 0);

const POWERS = range(N).reduce<number[]>((powers, i) => [...powers, i === 0 ? 1 : multiply(powers[i - 1]!, ROOT_OF_UNITY)], []);
const ZETAS = range(N).map((i) => POWERS[reverseBits(i)]!);

/** FIPS 204 Algorithm 41. */
function ntt(polynomial: readonly number[]): number[] {
  const result = [...polynomial];
  let block = 0;
  for (let half = N / 2; half >= 1; half /= 2) {
    for (let start = 0; start < N; start += 2 * half) {
      block += 1;
      for (let j = start; j < start + half; j += 1) {
        const product = multiply(ZETAS[block]!, result[j + half]!);
        result[j + half] = (result[j]! - product + Q) % Q;
        result[j] = (result[j]! + product) % Q;
      }
    }
  }
  return result;
}

/** FIPS 204 Algorithm 30: uniform coefficients by rejection sampling. */
function sampleUniform(rho: Uint8Array, row: number, column: number): number[] {
  const xof = shake128.create().update(concatBytes(rho, new Uint8Array([column, row])));
  const result: number[] = [];
  while (result.length < N) {
    const block = xof.xof(SHAKE128_BLOCK_BYTES);
    for (let i = 0; i < block.length && result.length < N; i += 3) {
      const candidate = (block[i]! | (block[i + 1]! << 8) | (block[i + 2]! << 16)) & 0x7fffff;
      if (candidate < Q) result.push(candidate);
    }
  }
  return result;
}

function decodeT1(bytes: Uint8Array): number[] {
  return range(N).map((i) => {
    const bit = i * T1_COEFFICIENT_BITS;
    const offset = Math.floor(bit / 8);
    return ((bytes[offset]! | (bytes[offset + 1]! << 8)) >> (bit % 8)) & 0x3ff;
  });
}

/** Eight 32-bit coefficients per word, the first in the lowest bits. */
const pack = (polynomial: readonly number[]): bigint[] =>
  range(N / COEFFICIENTS_PER_WORD).map((word) =>
    range(COEFFICIENTS_PER_WORD).reduce(
      (packed, i) => packed | (BigInt(polynomial[word * COEFFICIENTS_PER_WORD + i]!) << BigInt(32 * i)),
      0n,
    ),
  );

export function encodeMldsaVerifierKey(publicKey: Hex): Hex {
  const bytes = hexToBytes(publicKey);
  if (bytes.length !== PUBLIC_KEY_BYTES) throw new Error(`An ML-DSA-44 public key has ${PUBLIC_KEY_BYTES} bytes`);
  const rho = bytes.subarray(0, RHO_BYTES);

  const matrix = range(ROWS).map((row) => range(COLUMNS).map((column) => pack(sampleUniform(rho, row, column))));
  const t1 = range(ROWS).map((row) => {
    const start = RHO_BYTES + row * T1_POLYNOMIAL_BYTES;
    const shifted = decodeT1(bytes.subarray(start, start + T1_POLYNOMIAL_BYTES)).map((x) => multiply(x, 2 ** DROPPED_BITS));
    return pack(ntt(shifted));
  });

  return encodeAbiParameters(
    [{ type: "bytes" }, { type: "bytes" }, { type: "bytes" }],
    [
      encodeAbiParameters([{ type: "uint256[][][]" }], [matrix]),
      bytesToHex(shake256(bytes, { dkLen: 64 })),
      encodeAbiParameters([{ type: "uint256[][]" }], [t1]),
    ],
  );
}
