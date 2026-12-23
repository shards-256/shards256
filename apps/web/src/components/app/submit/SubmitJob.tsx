"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { parseEther, type Address, type Hex } from "viem";
import { contractAddresses, explorerTxUrl, networkConfig } from "@/config/network";
import { appPagePath } from "@/config/routes";
import { submitCopy } from "@/content/apps";
import { poolTemplates } from "@/content/network";
import { indexer } from "@/lib/indexer/client";
import { completedThrough, stepStates, type StepState } from "@/lib/indexer/stages";
import type { JobStage, JobTemplateId, PoolSummary } from "@shards256/types";
import { useIndexer } from "@/lib/indexer/useIndexer";
import { formatBytes, nativeSymbol } from "@/lib/format";
import { cn } from "@/lib/cn";
import { DataState } from "../DataState";
import { ComingSoon } from "../ComingSoon";
import { Panel } from "../Panel";
import { ProgressSteps, type ProgressStep } from "../ProgressSteps";
import { WalletGate } from "../WalletGate";
import controls from "../controls.module.css";
import { ResultKeyField } from "./ResultKeyField";
import styles from "./SubmitJob.module.css";
import { useJobSubmission, type SubmitError, type SubmitPhase } from "./useJobSubmission";

const JOB_POLL_MS = 15_000;
const CLIENT_PHASES = ["verifying", "encrypting", "uploading", "escrow"] as const;
type ClientPhase = (typeof CLIENT_PHASES)[number];
/** Milestones the indexer reports after escrow; each one completes the matching step. */
const NETWORK_STAGES = ["running", "receipt_signed", "epoch_settled", "anchored"] as const satisfies readonly JobStage[];
type NetworkStage = (typeof NETWORK_STAGES)[number];

const isNetworkStage = (stage: JobStage): stage is NetworkStage => (NETWORK_STAGES as readonly JobStage[]).includes(stage);

const parsePayment = (value: string): bigint | null => {
  try {
    const wei = parseEther(value);
    return wei > 0n ? wei : null;
  } catch {
    return null;
  }
};

export function SubmitJob({ initialPoolId }: { initialPoolId?: string }) {
  const pools = useIndexer(["pools"], indexer.pools);

  if (!contractAddresses.jobMarket) return <ComingSoon />;
  if (pools.status !== "ok") return <DataState status={pools.status} />;

  return <WalletGate>{(address) => <SubmitJobFlow client={address} pools={pools.data} initialPoolId={initialPoolId} />}</WalletGate>;
}

function SubmitJobFlow({ client, pools, initialPoolId }: { client: Address; pools: readonly PoolSummary[]; initialPoolId?: string }) {
  const fileInputId = useId();
  const [poolId, setPoolId] = useState(pools.some((pool) => pool.id === initialPoolId) ? (initialPoolId ?? "") : "");
  const [template, setTemplate] = useState<JobTemplateId>(poolTemplates[0].label);
  const [file, setFile] = useState<File | null>(null);
  const [payment, setPayment] = useState("");
  const [resultPublicKey, setResultPublicKey] = useState<Hex | null>(null);
  const job = useJobSubmission();

  const paymentWei = parsePayment(payment);
  const fileTooLarge = file !== null && file.size > networkConfig.maxUploadBytes;
  const canSubmit = Boolean(poolId && file && paymentWei && resultPublicKey && !fileTooLarge);
  const started = job.phase !== "idle";

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canSubmit && file && paymentWei && resultPublicKey) {
      void job.submit({ poolId: poolId as Hex, template, client, resultPublicKey, file, paymentWei });
    }
  };

  return (
    <div className={controls.columns}>
      <Panel title={submitCopy.formTitle} actions={<span className={controls.badge}>{submitCopy.encryptionBadge}</span>}>
        <form className={controls.stack} onSubmit={onSubmit}>
          <fieldset className={styles.fieldset} disabled={started}>
            <label className={controls.field}>
              <span className={controls.label}>{submitCopy.poolLabel}</span>
              <select className={controls.select} value={poolId} onChange={(event) => setPoolId(event.target.value)} required>
                <option value="" disabled>
                  {submitCopy.poolPlaceholder}
                </option>
                {pools.map((pool) => (
                  <option key={pool.id} value={pool.id}>
                    {pool.name} ({pool.runeTicker})
                  </option>
                ))}
              </select>
            </label>

            <div className={controls.field}>
              <span className={controls.label}>{submitCopy.workloadLabel}</span>
              <div className={controls.chips} role="group" aria-label={submitCopy.workloadLabel}>
                {poolTemplates.map((option) => (
                  <button key={option.label} type="button" className={controls.chip} aria-pressed={template === option.label} onClick={() => setTemplate(option.label)}>
                    {option.value}
                  </button>
                ))}
              </div>
            </div>

            <div className={controls.field}>
              <span className={controls.label}>{submitCopy.fileLabel}</span>
              <label htmlFor={fileInputId} className={styles.dropzone}>
                <span className={styles.fileName}>{file ? file.name : submitCopy.fileEmpty}</span>
                <span className={cn(controls.hint, fileTooLarge && controls.error)}>
                  {fileTooLarge ? submitCopy.fileTooLarge(formatBytes(networkConfig.maxUploadBytes)) : file ? formatBytes(file.size) : submitCopy.fileHint}
                </span>
              </label>
              <input id={fileInputId} type="file" className="sr-only" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </div>

            <label className={controls.field}>
              <span className={controls.label}>{submitCopy.paymentLabel(nativeSymbol)}</span>
              <input
                className={cn(controls.input, controls.mono)}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.0"
                value={payment}
                onChange={(event) => setPayment(event.target.value)}
              />
              <span className={controls.hint}>{submitCopy.paymentHint}</span>
            </label>

            <ResultKeyField onChange={setResultPublicKey} />
          </fieldset>

          {!started && (
            <button type="submit" className={cn(controls.button, controls.block)} disabled={!canSubmit}>
              {submitCopy.submit}
            </button>
          )}
        </form>
      </Panel>

      {started && <JobTracker job={job} />}
    </div>
  );
}

function JobTracker({ job }: { job: ReturnType<typeof useJobSubmission> }) {
  const status = useIndexer(["job", job.jobId], () => indexer.job(job.jobId ?? ""), {
    enabled: Boolean(job.jobId),
    refetchInterval: JOB_POLL_MS,
  });
  const record = status.status === "ok" ? status.data : null;

  const client = clientStepStates(job.phase, job.error);
  const failed = record?.stage === "failed";
  const network = job.jobId
    ? stepStates(NETWORK_STAGES, completedThrough(NETWORK_STAGES, record && isNetworkStage(record.stage) ? record.stage : null), failed)
    : stepStates(NETWORK_STAGES, -1);

  const steps: ProgressStep[] = [
    {
      id: "verify",
      label: submitCopy.steps.verify,
      state: client.verifying,
      detail: job.error === "noKey" || job.error === "keyMismatch" ? submitCopy.errors[job.error] : undefined,
    },
    { id: "encrypt", label: submitCopy.steps.encrypt, state: client.encrypting, detail: job.error === "encrypt" ? submitCopy.errors.encrypt : undefined },
    { id: "upload", label: submitCopy.steps.upload, state: client.uploading, detail: job.error === "upload" ? submitCopy.errors.upload : undefined },
    {
      id: "escrow",
      label: submitCopy.steps.escrow,
      state: client.escrow,
      detail: job.error === "rejected" ? submitCopy.errors.rejected : undefined,
      link: job.escrowHash ? { label: shortLabel(job.escrowHash), href: explorerTxUrl(job.escrowHash) } : undefined,
    },
    { id: "running", label: submitCopy.steps.running, state: network.running, detail: failed ? submitCopy.errors.failed : undefined },
    { id: "receipt", label: submitCopy.steps.receipt, state: network.receipt_signed },
    { id: "settled", label: submitCopy.steps.settled, state: network.epoch_settled },
    { id: "anchored", label: submitCopy.steps.anchored, state: network.anchored },
  ];

  return (
    <Panel title={submitCopy.trackerTitle}>
      {job.jobId && (
        <p className={styles.jobId}>
          <span className={controls.muted}>{submitCopy.jobIdLabel}</span>
          <span className={controls.mono}>{job.jobId}</span>
        </p>
      )}
      <ProgressSteps steps={steps} label={submitCopy.trackerLabel} />
      <div className={controls.row}>
        {job.jobId && (
          <Link href={appPagePath("receipts")} className={cn(controls.button, controls.secondary)}>
            {submitCopy.checkReceipt}
          </Link>
        )}
        {(job.phase === "submitted" || job.phase === "error") && (
          <button type="button" className={cn(controls.button, controls.secondary)} onClick={job.reset}>
            {submitCopy.newJob}
          </button>
        )}
      </div>
    </Panel>
  );
}

const shortLabel = (hash: string) => `${hash.slice(0, 10)}...`;

/** Which client step each error belongs to. */
const ERROR_PHASE: Record<SubmitError, ClientPhase> = {
  noKey: "verifying",
  keyMismatch: "verifying",
  encrypt: "encrypting",
  upload: "uploading",
  rejected: "escrow",
  failed: "escrow",
};

/** States of the steps that run in the browser before the job reaches the network. */
function clientStepStates(phase: SubmitPhase, error: SubmitError | null): Record<ClientPhase, StepState> {
  if (phase === "submitted") return stepStates(CLIENT_PHASES, CLIENT_PHASES.length);
  if (phase === "error") return stepStates(CLIENT_PHASES, CLIENT_PHASES.indexOf(ERROR_PHASE[error ?? "failed"]), true);
  return stepStates(CLIENT_PHASES, phase === "idle" ? -1 : CLIENT_PHASES.indexOf(phase));
}
