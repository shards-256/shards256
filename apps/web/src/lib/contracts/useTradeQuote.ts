"use client";

import { bondingCurveAbi, wrappedRuneAbi } from "@shards256/contracts-sdk";
import { BaseError, ContractFunctionRevertedError, type Address } from "viem";
import { useReadContract, useReadContracts } from "wagmi";

/** Prices move with every trade of others, so an open form keeps asking. */
const REFRESH_MS = 5_000;
const SIZE_ERRORS = new Set(["InventoryExceeded", "ReserveLimitReached", "InvalidAmount"]);

export type Side = "buy" | "sell";

export interface TradeQuote {
  output: bigint;
  fee: bigint;
}

const isSizeError = (error: unknown): boolean => {
  const revert = error instanceof BaseError ? error.walk((cause) => cause instanceof ContractFunctionRevertedError) : null;
  return revert instanceof ContractFunctionRevertedError && SIZE_ERRORS.has(revert.data?.errorName ?? "");
};

/** Output and fee of a trade as the curve calculates them, with fee and price impact included. */
export function useTradeQuote(curve: Address, side: Side, amount: bigint | null) {
  const query = useReadContract({
    address: curve,
    abi: bondingCurveAbi,
    functionName: side === "buy" ? "quoteBuy" : "quoteSell",
    args: [amount ?? 0n],
    query: { enabled: amount !== null, refetchInterval: REFRESH_MS, retry: (count, error) => !isSizeError(error) && count < 2 },
  });
  const quote: TradeQuote | null = amount !== null && query.data && !query.isError ? query.data : null;
  return { quote, error: amount !== null && query.isError ? (isSizeError(query.error) ? ("tooLarge" as const) : ("noQuote" as const)) : null };
}

/** Why the curve would refuse every trade right now, or null. */
export function useCurveClosed(curve: Address, rune: Address): "paused" | "unbacked" | null {
  const { data } = useReadContracts({
    contracts: [
      { address: curve, abi: bondingCurveAbi, functionName: "paused" },
      { address: rune, abi: wrappedRuneAbi, functionName: "isBacked" },
    ],
    query: { refetchInterval: REFRESH_MS },
  });
  if (data?.[0].result === true) return "paused";
  return data?.[1].result === false ? "unbacked" : null;
}
