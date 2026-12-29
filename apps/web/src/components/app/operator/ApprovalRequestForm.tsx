"use client";

import type { NodeRegistration } from "@shards256/types";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { useSignMessage } from "wagmi";
import { operatorCopy } from "@/content/apps";
import { cn } from "@/lib/cn";
import { isUserRejection } from "@/lib/contracts/useContractAction";
import { requestApproval } from "@/lib/registration";
import controls from "../controls.module.css";
import styles from "./Operator.module.css";

const copy = operatorCopy.approval;

type Status = "idle" | "signing" | "requested" | "rejected" | "failed";

const STEP_PROGRESS: Partial<Record<Status, { label: string; percent: number }>> = {
  signing: { label: "Step 2/3 · Confirm signature in your wallet...", percent: 65 },
  requested: { label: "Step 3/3 · Submitting approval on-chain, waiting for confirmation...", percent: 90 },
};

/** Asks for the approval of the keys in the registration file. The approval itself shows up in the contract. */
export function ApprovalRequestForm({
  account,
  registration,
  autoStart = false,
}: {
  account: Address;
  registration: NodeRegistration;
  autoStart?: boolean;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const { signMessageAsync } = useSignMessage();
  const started = useRef(false);

  const send = useCallback(async () => {
    setStatus("signing");
    try {
      await requestApproval(registration, (message) => signMessageAsync({ account, message }));
      setStatus("requested");
    } catch (error) {
      setStatus(isUserRejection(error) ? "rejected" : "failed");
    }
  }, [account, registration, signMessageAsync]);

  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    void send();
  }, [autoStart, send]);

  const progress = STEP_PROGRESS[status];

  return (
    <>
      {progress && (
        <div className={styles.progressBox} role="status" aria-live="polite">
          <div className={styles.progressHeader}>
            <span className={styles.spinner} aria-hidden="true" />
            <span>{progress.label}</span>
          </div>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      )}
      {status !== "requested" && status !== "signing" && (
        <button type="button" className={cn(controls.button, controls.start)} onClick={() => void send()}>
          {copy.submit}
        </button>
      )}
      <p className={cn(controls.note, (status === "rejected" || status === "failed") && controls.error)} role="status">
        {status === "requested" ? copy.requested : status === "rejected" ? copy.rejected : status === "failed" ? copy.failed : copy.hint}
      </p>
    </>
  );
}
