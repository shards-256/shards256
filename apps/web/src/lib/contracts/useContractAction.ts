"use client";

import { useWaitForTransactionReceipt, useWriteContract } from "wagmi";

export type ActionState = "idle" | "signing" | "confirming" | "success" | "error" | "rejected";

export const isUserRejection = (error: unknown): boolean =>
  error instanceof Error && /reject|denied|cancel/i.test(`${error.name} ${error.message}`);

/**
 * One contract write and its confirmation, reduced to a single state the UI can show.
 * Wraps wagmi so every page reports wallet prompts, confirmations and failures the same way.
 */
export function useContractAction() {
  const write = useWriteContract();
  const receipt = useWaitForTransactionReceipt({ hash: write.data });

  const state: ActionState = write.isPending
    ? "signing"
    : write.isError
      ? isUserRejection(write.error)
        ? "rejected"
        : "error"
      : receipt.isLoading
        ? "confirming"
        : receipt.isError || receipt.data?.status === "reverted"
          ? "error"
          : receipt.isSuccess
            ? "success"
            : "idle";

  return { state, hash: write.data, receipt: receipt.data, writeContract: write.writeContract, reset: write.reset };
}
