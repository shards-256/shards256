import { parseUnits } from "viem";

const BASIS_POINTS = 10_000;

export type AmountError = "invalidAmount" | "tooManyDecimals";

/** Parses what the user typed. Extra decimals are an error, because rounding would trade another amount. */
export function parseAmount(input: string, decimals: number): { amount: bigint | null; error: AmountError | null } {
  const value = input.trim();
  if (!value) return { amount: null, error: null };
  if (!/^(\d+\.?\d*|\.\d+)$/.test(value)) return { amount: null, error: "invalidAmount" };
  if ((value.split(".")[1] ?? "").length > decimals) return { amount: null, error: "tooManyDecimals" };
  const amount = parseUnits(value, decimals);
  return { amount: amount > 0n ? amount : null, error: null };
}

/** Lowest output the user accepts. `slippage` is a ratio. */
export const minimumOutput = (output: bigint, slippage: number): bigint =>
  (output * BigInt(BASIS_POINTS - Math.round(slippage * BASIS_POINTS))) / BigInt(BASIS_POINTS);
