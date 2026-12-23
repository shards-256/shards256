import type { CurvePoint } from "@shards256/types";

/** Steps between the first and the last point of the price curve. */
const CURVE_STEPS = 48n;
const PROGRESS_SCALE = 1_000_000n;

export interface CurveTerms {
  /** Amounts in the smallest unit. */
  supply: bigint;
  virtualWei: bigint;
  virtualRune: bigint;
  divisibility: number;
}

export interface CurveReserves {
  wei: bigint;
  rune: bigint;
}

/** Same rounding as BondingCurve.currentPrice. */
export const priceOf = (terms: CurveTerms, reserves: CurveReserves): bigint =>
  ((terms.virtualWei + reserves.wei) * 10n ** BigInt(terms.divisibility)) / (terms.virtualRune + reserves.rune);

/** Share of the supply that has been bought, 0 to 1. */
export const progressOf = (terms: CurveTerms, reserves: CurveReserves): number =>
  Number(((terms.supply - reserves.rune) * PROGRESS_SCALE) / terms.supply) / Number(PROGRESS_SCALE);

/** Price after each part of the supply is sold, without fees: the product of both reserves stays the same. */
export function curveOf(terms: CurveTerms): CurvePoint[] {
  const product = terms.virtualWei * (terms.virtualRune + terms.supply);
  return Array.from({ length: Number(CURVE_STEPS) + 1 }, (_, step) => {
    const sold = (terms.supply * BigInt(step)) / CURVE_STEPS;
    const rune = terms.supply - sold;
    const wei = product / (terms.virtualRune + rune) - terms.virtualWei;
    return { supply: Number(sold) / 10 ** terms.divisibility, priceWei: priceOf(terms, { wei, rune }).toString() };
  });
}
