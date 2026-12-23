import { actionCopy } from "@/content/apps";
import type { ActionState } from "@/lib/contracts/useContractAction";
import { cn } from "@/lib/cn";
import controls from "./controls.module.css";

/** Submit button of a form that sends one transaction. */
export function ActionButton({ state, label, disabled }: { state: ActionState; label: string; disabled?: boolean }) {
  const busy = state === "signing" || state === "confirming";
  return (
    <button type="submit" className={cn(controls.button, controls.start)} disabled={disabled || busy}>
      {state === "signing" ? actionCopy.pending : state === "confirming" ? actionCopy.confirming : label}
    </button>
  );
}
