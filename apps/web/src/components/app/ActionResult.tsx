import { explorerTxUrl } from "@/config/network";
import { actionCopy } from "@/content/apps";
import type { ActionState } from "@/lib/contracts/useContractAction";
import { cn } from "@/lib/cn";
import controls from "./controls.module.css";

interface ActionResultProps {
  state: ActionState;
  hash?: string;
  /** Without it, success shows nothing: the next step on the page is the answer. */
  success?: string;
}

/** Outcome of a wallet transaction, with a link to it. */
export function ActionResult({ state, hash, success }: ActionResultProps) {
  const failed = state === "error" || state === "rejected";
  if (!failed && !(state === "success" && success)) return null;
  return (
    <p className={cn(controls.note, failed && controls.error)} role={failed ? "alert" : "status"}>
      {state === "rejected" ? actionCopy.rejected : failed ? actionCopy.failed : success}{" "}
      {hash && (
        <a href={explorerTxUrl(hash)} target="_blank" rel="noopener noreferrer">
          {actionCopy.viewTx}
        </a>
      )}
    </p>
  );
}
