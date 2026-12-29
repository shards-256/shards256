"use client";

import { useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { actionCopy } from "@/content/apps";

export type ActionState = "idle" | "signing" | "confirming" | "success" | "error" | "rejected";

export const isUserRejection = (error: unknown): boolean =>
  error instanceof Error && /reject|denied|cancel/i.test(`${error.name} ${error.message}`);

const FRIENDLY_ERROR_RULES: ReadonlyArray<{ pattern: RegExp; message: string }> = [
  { pattern: /insufficient funds|exceeds the balance|not enough/i, message: "Your wallet doesn't have enough ETH to cover this transaction and network fee." },
  { pattern: /wrong network|chain mismatch|unsupported chain|switch chain/i, message: "Your wallet is on the wrong network. Please switch to the active network and try again." },
  { pattern: /TickerTaken/i, message: "That Rune ticker is already taken. Please choose a different ticker." },
  { pattern: /AlreadyRegistered|OperatorAlreadyRegistered/i, message: "This wallet is already registered as an operator." },
  { pattern: /OperatorNotEligible|NotApproved/i, message: "Your node keys must be approved and minimum stake deposited before continuing." },
  { pattern: /Slippage|TooLittleReceived|TooMuchPaid/i, message: "The price moved beyond your slippage limit. Try again or increase slippage slightly." },
  { pattern: /timeout|network|fetch|failed to fetch|rate limit|429|503/i, message: "The network is busy right now. Please wait a moment and try again." },
];

/** Converts raw wallet or contract errors into a plain, user-friendly message. */
export function friendlyTxError(error: unknown): string {
  if (isUserRejection(error)) return actionCopy.rejected;
  const raw = error instanceof Error ? `${error.name} ${error.message}` : "";
  const match = FRIENDLY_ERROR_RULES.find((rule) => rule.pattern.test(raw));
  return match ? match.message : actionCopy.failed;
}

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

  const errorMessage =
    state === "rejected"
      ? actionCopy.rejected
      : state === "error"
        ? friendlyTxError(write.error ?? receipt.error)
        : undefined;

  return { state, errorMessage, hash: write.data, receipt: receipt.data, writeContract: write.writeContract, reset: write.reset };
}
