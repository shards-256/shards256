import { bitcoinTxUrl, explorerTxUrl } from "@/config/network";
import { ETCH_CONFIRMATIONS, operatorCopy } from "@/content/apps";
import type { ActionState } from "@/lib/contracts/useContractAction";
import { shortAddress } from "@/lib/format";
import { completedThrough, stepStates, type StepState } from "@/lib/indexer/stages";
import type { OperatorStatus } from "@/lib/indexer/types";
import { Panel } from "../Panel";
import { ProgressSteps, type ProgressStep } from "../ProgressSteps";
import type { RegistrationProgress } from "./RegisterForm";

const STEPS = ["register", "createPool", "commit", "reveal", "live"] as const;

/** Indexer milestones, each completing the steps up to it. */
const STAGE_STEP: Record<Exclude<OperatorStatus["stage"], "failed">, (typeof STEPS)[number]> = {
  registered: "register",
  pool_commit: "createPool",
  pool_reveal: "commit",
  live: "live",
};

const fromWallet = (state: ActionState): StepState =>
  state === "success" ? "done" : state === "rejected" || state === "error" ? "error" : state === "idle" ? "pending" : "active";

interface LaunchTrackerProps {
  status: OperatorStatus | null;
  wallet: RegistrationProgress | null;
}

/** Pool launch progress: two wallet transactions, then the Bitcoin etch tracked through the indexer. */
export function LaunchTracker({ status, wallet }: LaunchTrackerProps) {
  const stage = status?.stage;
  const failed = stage === "failed";
  // The Bitcoin etch is the only asynchronous part, so a failed launch is reported on the commit step.
  const states = failed
    ? stepStates(STEPS, STEPS.indexOf("commit"), true)
    : stepStates(STEPS, completedThrough(STEPS, stage ? STAGE_STEP[stage] : null));

  // Before the indexer sees the operator, the wallet's own transaction states are the source of truth.
  if (wallet && !status) {
    states.register = fromWallet(wallet.register);
    states.createPool = wallet.register === "success" ? fromWallet(wallet.createPool) : "pending";
  }
  // The pool transaction can confirm before the indexer catches up.
  if (wallet?.createPool === "success" && states.createPool !== "done") {
    states.createPool = "done";
    states.commit = "active";
  }

  const walletError = wallet && (wallet.register === "rejected" || wallet.createPool === "rejected") ? operatorCopy.errors.rejected : undefined;
  const confirmations = status ? operatorCopy.confirmations(status.confirmations, ETCH_CONFIRMATIONS) : undefined;

  const steps: ProgressStep[] = [
    {
      id: "register",
      label: operatorCopy.steps.register,
      state: states.register,
      detail: states.register === "error" ? walletError : undefined,
      link: wallet?.registerHash ? { label: shortAddress(wallet.registerHash), href: explorerTxUrl(wallet.registerHash) } : undefined,
    },
    {
      id: "createPool",
      label: operatorCopy.steps.createPool,
      state: states.createPool,
      detail: states.createPool === "error" ? walletError : undefined,
      link: wallet?.createPoolHash ? { label: shortAddress(wallet.createPoolHash), href: explorerTxUrl(wallet.createPoolHash) } : undefined,
    },
    {
      id: "commit",
      label: operatorCopy.steps.commit,
      state: states.commit,
      detail: states.commit === "active" && status?.stage === "pool_commit" ? confirmations : failed ? operatorCopy.errors.failed : undefined,
      link: status?.etchCommitTx ? { label: shortAddress(status.etchCommitTx), href: bitcoinTxUrl(status.etchCommitTx) } : undefined,
    },
    {
      id: "reveal",
      label: operatorCopy.steps.reveal,
      state: states.reveal,
      detail: states.reveal === "active" ? confirmations : undefined,
      link: status?.etchRevealTx ? { label: shortAddress(status.etchRevealTx), href: bitcoinTxUrl(status.etchRevealTx) } : undefined,
    },
    { id: "live", label: operatorCopy.steps.live, state: states.live },
  ];

  return (
    <Panel title={operatorCopy.trackerTitle}>
      <ProgressSteps steps={steps} label={operatorCopy.trackerLabel} />
    </Panel>
  );
}
