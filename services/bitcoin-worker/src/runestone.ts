/** Encoding of an etching, as in https://docs.ordinals.com/runes/specification.html */
import { concatBytes, numberToBytes } from "viem";
import type { BitcoinNetwork } from "./etch-transactions.ts";

const OP_RETURN = 0x6a;
const OP_13 = 0x5d;
const MAX_PUSH_BYTES = 75;
const TAG = { divisibility: 1n, flags: 2n, rune: 4n, premine: 6n } as const;
const FLAG_ETCHING = 1n;
const LETTERS = 26n;
const CHAR_CODE_A = 65;

/** A = 0, Z = 25, AA = 26, and so on. */
export function runeNumber(name: string): bigint {
  if (!/^[A-Z]{1,26}$/.test(name)) throw new Error(`${name} is not a Rune name`);
  let number = -1n;
  for (const letter of name) number = (number + 1n) * LETTERS + BigInt(letter.charCodeAt(0) - CHAR_CODE_A);
  return number;
}

/** What the commit has to contain: the name as a little-endian number without zero bytes at the end. */
export const runeCommitment = (name: string): Uint8Array => {
  const number = runeNumber(name);
  return number === 0n ? new Uint8Array() : numberToBytes(number).reverse();
};

function varint(value: bigint): number[] {
  const bytes: number[] = [];
  for (; value > 0x7fn; value >>= 7n) bytes.push(Number(value & 0x7fn) | 0x80);
  return [...bytes, Number(value)];
}

export interface Etching {
  name: string;
  supply: bigint;
  divisibility: number;
}

/** Block from which a network accepts Runes. */
const FIRST_RUNE_BLOCK: Record<BitcoinNetwork, number> = { signet: 0, mainnet: 840_000 };
/** Every so many blocks after it, names that are one letter shorter become available. */
const UNLOCK_INTERVAL = 17_500;
const LONGEST_LOCKED_NAME = 12;

/**
 * Smallest name number that can be etched in the block after `height`, by the rule of the Runes protocol.
 * It is computed here, because the UniSat servers do not agree with each other about it.
 */
export function minimumRuneNumber(height: number, network: BitcoinNetwork): bigint {
  // The protocol counts block 0 as the first step, so block n is at step n + 1.
  const nextStep = height + 2;
  const progress = Math.max(nextStep - FIRST_RUNE_BLOCK[network], 0);
  const locked = LONGEST_LOCKED_NAME - Math.floor(progress / UNLOCK_INTERVAL);
  if (locked < 1) return 0n;
  const [shorter, longer] = [runeNumber("A".repeat(locked)), runeNumber("A".repeat(locked + 1))];
  return longer - ((longer - shorter) * BigInt(progress % UNLOCK_INTERVAL)) / BigInt(UNLOCK_INTERVAL);
}

/** Script that etches the Rune without open mints. The whole supply goes to the first output that is not an OP_RETURN. */
export function encodeEtching({ name, supply, divisibility }: Etching): Uint8Array {
  const fields = [TAG.flags, FLAG_ETCHING, TAG.rune, runeNumber(name), TAG.premine, supply, TAG.divisibility, BigInt(divisibility)];
  const payload = Uint8Array.from(fields.flatMap(varint));
  // Two numbers of 128 bits and the small fields always fit into one push.
  if (payload.length > MAX_PUSH_BYTES) throw new Error("The etching is too long for one push");
  return concatBytes([Uint8Array.of(OP_RETURN, OP_13, payload.length), payload]);
}
