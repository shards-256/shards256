import type { OperatorStatus } from "@shards256/types";
import { bitcoinTxUrl, networkConfig } from "@/config/network";
import { operatorCopy } from "@/content/apps";
import { shortAddress } from "@/lib/format";
import { completedThrough, stepStates } from "@/lib/indexer/stages";
import { Panel } from "../Panel";
import { ProgressSteps } from "../ProgressSteps";

const STEPS = ["register", "stake", "createPool", "commit", "reveal", "live"] as const;
export type LaunchStep = (typeof STEPS)[number];

/** Last finished step per stage of the Bitcoin etch, which only the API knows. */
const ETCH_STEP: Partial<Record<OperatorStatus["stage"], LaunchStep>> = { pool_reveal: "commit", live: "live" };

interface LaunchTrackerProps {
  /** Last step that the contracts show as finished, or null when there is none. */
  completed: LaunchStep | null;
  /** Null until the API has indexed the operator. */
  record: OperatorStatus | null;
}

/** Pool launch: three wallet transactions, then the Bitcoin etch, tracked through the API. */
export function LaunchTracker({ completed, record }: LaunchTrackerProps) {
  const requested = completed === "createPool";
  const failed = requested && record?.stage === "failed";
  const etched = (requested && record && ETCH_STEP[record.stage]) || completed;
  const states = stepStates(STEPS, completedThrough(STEPS, etched), failed);
  const link = (txid: string | null | undefined) => (requested && txid ? { label: shortAddress(txid), href: bitcoinTxUrl(txid) } : undefined);

  const etchDetail = (txid: string | null | undefined): string =>
    record && txid ? operatorCopy.confirmations(record.confirmations, networkConfig.bitcoinConfirmations) : operatorCopy.waitingForEtch;

  return (
    <Panel title={operatorCopy.trackerTitle}>
      <ProgressSteps
        label={operatorCopy.trackerLabel}
        steps={STEPS.map((id) => ({
          id,
          label: operatorCopy.steps[id],
          state: states[id],
          detail:
            id === "commit" && failed
              ? operatorCopy.launchFailed
              : id === "commit" && states.commit === "active"
                ? etchDetail(record?.etchCommitTx)
                : id === "reveal" && states.reveal === "active" && record?.etchRevealTx
                  ? etchDetail(record.etchRevealTx)
                  : undefined,
          link: id === "commit" ? link(record?.etchCommitTx) : id === "reveal" ? link(record?.etchRevealTx) : undefined,
        }))}
      />
    </Panel>
  );
}
