"use client";

import type { ReceiptReport, SignedReceipt } from "@shards256/sdk";
import { useQuery } from "@tanstack/react-query";
import { networkConfig } from "@/config/network";
import { receiptsCopy } from "@/content/apps";
import { canVerifyReceipts, verifyInBrowser } from "@/lib/receipts/verify";
import { cn } from "@/lib/cn";
import { Panel } from "../Panel";
import controls from "../controls.module.css";
import styles from "./ReceiptChecks.module.css";

const CHECK_ORDER = ["job", "mldsa", "ecdsa", "epoch", "anchor"] as const;

const summaryOf = (report: ReceiptReport): keyof typeof receiptsCopy.summary =>
  report.verified ? "pass" : CHECK_ORDER.some((check) => report[check] === "fail") ? "fail" : "pending";

export function ReceiptChecks({ jobId, receipt }: { jobId: string; receipt: SignedReceipt }) {
  const { data: report, isError, refetch } = useQuery({
    queryKey: ["receipt-checks", jobId, receipt],
    queryFn: () => verifyInBrowser(jobId, receipt),
    enabled: canVerifyReceipts,
  });

  return (
    <Panel title={receiptsCopy.checksTitle} description={receiptsCopy.checksBody}>
      {!canVerifyReceipts ? (
        <p className={controls.note}>{receiptsCopy.notDeployed(networkConfig.chain.name)}</p>
      ) : isError ? (
        <div className={controls.stack}>
          <p className={cn(controls.note, controls.error)} role="alert">
            {receiptsCopy.unreadable}
          </p>
          <button type="button" className={cn(controls.button, controls.secondary, controls.start)} onClick={() => void refetch()}>
            {receiptsCopy.retry}
          </button>
        </div>
      ) : (
        <div className={controls.stack} aria-live="polite">
          <ul className={styles.checks}>
            {CHECK_ORDER.map((check) => {
              const result = report?.[check];
              return (
                <li key={check} className={styles.check}>
                  <span>{receiptsCopy.checks[check]}</span>
                  <span className={cn(controls.badge, result === "pass" && controls.badgeOk, result === "fail" && styles.fail)}>
                    {result ? receiptsCopy[result] : receiptsCopy.checking}
                  </span>
                </li>
              );
            })}
          </ul>
          {report && <p className={cn(controls.note, summaryOf(report) === "fail" && controls.error)}>{receiptsCopy.summary[summaryOf(report)]}</p>}
        </div>
      )}
    </Panel>
  );
}
