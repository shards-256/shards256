"use client";

import type { SignedReceipt } from "@shards256/sdk";
import { useId, useState, type FormEvent } from "react";
import { networkConfig } from "@/config/network";
import { receiptsCopy } from "@/content/apps";
import { cn } from "@/lib/cn";
import { downloadBlob } from "@/lib/dom";
import { indexer } from "@/lib/indexer/client";
import { useReceiptReport } from "@/lib/receipts/useReceiptReport";
import { openResult, type OpenError } from "@/lib/results/open-result";
import { Panel } from "../Panel";
import controls from "../controls.module.css";

const copy = receiptsCopy.result;

type Status = "idle" | "opening" | "saved" | "missing" | "unavailable" | OpenError;

/** Lets the client open its result. Shown once the browser has confirmed that the job's node signed the receipt. */
export function OpenResult({ jobId, receipt }: { jobId: string; receipt: SignedReceipt }) {
  const keyInputId = useId();
  const { data: report } = useReceiptReport(jobId, receipt);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  // Only a signed receipt says which file is the real result.
  const signed = report?.job === "pass" && report.mldsa === "pass" && report.ecdsa === "pass";
  if (!signed || !networkConfig.uploadsEnabled) return null;

  const open = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!keyFile) return;
    setStatus("opening");
    try {
      // Asked for on every try, because the address works for a few minutes only.
      const download = await indexer.result(jobId);
      if (download.status !== "ok") return setStatus(download.status === "not_found" ? "missing" : "unavailable");
      const opened = await openResult({ jobId, keyFile, passphrase, download: download.data, outputHash: receipt.body.outputHash });
      if (!opened.ok) return setStatus(opened.error);
      downloadBlob(copy.fileName(jobId), opened.result);
      setPassphrase("");
      setStatus("saved");
    } catch {
      setStatus("unavailable");
    }
  };

  const opening = status === "opening";
  return (
    <Panel title={copy.title} description={copy.body}>
      <form className={controls.stack} onSubmit={(event) => void open(event)}>
        <div className={controls.field}>
          <span className={controls.label}>{copy.keyLabel}</span>
          <div className={controls.row}>
            <label htmlFor={keyInputId} className={cn(controls.button, controls.secondary)}>
              {copy.chooseKey}
            </label>
            <span className={controls.hint}>{keyFile ? keyFile.name : copy.keyEmpty}</span>
          </div>
          <input
            id={keyInputId}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            disabled={opening}
            onChange={(event) => {
              setKeyFile(event.target.files?.[0] ?? null);
              setStatus("idle");
            }}
          />
        </div>
        <label className={controls.field}>
          <span className={controls.label}>{copy.passphrase}</span>
          <input
            className={controls.input}
            type="password"
            autoComplete="current-password"
            value={passphrase}
            disabled={opening}
            onChange={(event) => setPassphrase(event.target.value)}
          />
        </label>
        <button type="submit" className={cn(controls.button, controls.start)} disabled={!keyFile || !passphrase || opening}>
          {opening ? copy.opening : copy.open}
        </button>
        <p className={status === "saved" ? controls.note : cn(controls.hint, controls.error)} role="status" hidden={status === "idle" || opening}>
          {status !== "idle" && status !== "opening" && copy.messages[status]}
        </p>
      </form>
    </Panel>
  );
}
