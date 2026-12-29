"use client";

import { useEffect } from "react";
import { explorerTxUrl } from "@/config/network";
import { actionCopy } from "@/content/apps";
import type { ActionState } from "@/lib/contracts/useContractAction";
import { cn } from "@/lib/cn";
import { useTxModal } from "./TxModalProvider";
import controls from "./controls.module.css";

interface ActionResultProps {
  state: ActionState;
  hash?: string;
  errorMessage?: string;
  /** Without it, success shows nothing inline, while still opening the success modal. */
  success?: string;
}

/** Outcome of a wallet transaction, with a modal on success and plain-language errors on failure. */
export function ActionResult({ state, hash, errorMessage, success }: ActionResultProps) {
  const modal = useTxModal();

  useEffect(() => {
    if (state === "success" && hash) {
      modal?.showSuccess({ hash, message: success });
    }
  }, [state, hash, success, modal]);

  const failed = state === "error" || state === "rejected";
  if (!failed && !(state === "success" && success)) return null;
  return (
    <p className={cn(controls.note, failed && controls.error)} role={failed ? "alert" : "status"}>
      {state === "rejected" ? actionCopy.rejected : failed ? (errorMessage ?? actionCopy.failed) : success}{" "}
      {hash && (
        <a href={explorerTxUrl(hash)} target="_blank" rel="noopener noreferrer">
          {actionCopy.viewTx}
        </a>
      )}
    </p>
  );
}
