"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { formatEther, parseEther, type Address, type Hex } from "viem";
import { contractAddresses, explorerTxUrl, networkConfig } from "@/config/network";
import { appPagePath } from "@/config/routes";
import { submitCopy } from "@/content/apps";
import { poolTemplates } from "@/content/network";
import { indexer } from "@/lib/indexer/client";
import { completedThrough, stepStates, type StepState } from "@/lib/indexer/stages";
import type { JobStage, PoolSummary } from "@shards256/types";
import { useIndexer } from "@/lib/indexer/useIndexer";
import { formatBytes, formatNative, formatTime, nativeSymbol, shortAddress } from "@/lib/format";
import { cn } from "@/lib/cn";
import { DataState } from "../DataState";
import { ComingSoon } from "../ComingSoon";
import { EmptyState } from "../EmptyState";
import { Panel } from "../Panel";
import { ProgressSteps, type ProgressStep } from "../ProgressSteps";
import { TxLink } from "../TxLink";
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

  if (!contractAddresses.jobMarket || !networkConfig.uploadsEnabled) return <ComingSoon />;
  if (pools.status !== "ok") return <DataState status={pools.status} />;

  const livePools = pools.data.filter((item) => !item.launchStatus || item.launchStatus === "live");
  return <WalletGate>{(address) => <SubmitJobFlow client={address} pools={livePools} initialPoolId={initialPoolId} />}</WalletGate>;
}

function SubmitJobFlow({ client, pools, initialPoolId }: { client: Address; pools: readonly PoolSummary[]; initialPoolId?: string }) {
  const fileInputId = useId();
  const [poolId, setPoolId] = useState(pools.some(({ id }) => id === initialPoolId) ? (initialPoolId ?? "") : "");
  const [file, setFile] = useState<File | null>(null);
  const [payment, setPayment] = useState("");
  const [resultPublicKey, setResultPublicKey] = useState<Hex | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const job = useJobSubmission();
  const history = useIndexer(["client-jobs", client], () => indexer.clientJobs(client), { refetchInterval: JOB_POLL_MS });

  const pool = pools.find(({ id }) => id === poolId);
  const paymentWei = parsePayment(payment);
  const fileTooLarge = file !== null && file.size > networkConfig.maxUploadBytes;
  const canSubmit = Boolean(pool && file && paymentWei && resultPublicKey && !fileTooLarge);
  const started = job.phase !== "idle";

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canSubmit && pool && file && paymentWei && resultPublicKey) {
      setSelectedJobId(null);
      void job.submit({ poolId: pool.id as Hex, template: pool.template, client, resultPublicKey, file, paymentWei });
    }
  };

  const prefillRetry = (nextPoolId: string, nextPaymentWei: string) => {
    setSelectedJobId(null);
    job.reset();
    if (pools.some(({ id }) => id === nextPoolId)) setPoolId(nextPoolId);
    setPayment(formatEther(BigInt(nextPaymentWei)));
  };

  return (
    <div className={controls.stack}>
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
                {pools.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name} ({option.runeTicker})
                  </option>
                ))}
              </select>
            </label>

            {pool && (
              <div className={controls.field}>
                <span className={controls.label}>{submitCopy.workloadLabel}</span>
                <span>{poolTemplates.find(({ label }) => label === pool.template)?.value ?? pool.template}</span>
              </div>
            )}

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

        {started ? (
          <JobTracker
            job={job}
            onRetry={
              pool && paymentWei
                ? () => prefillRetry(pool.id, paymentWei.toString())
                : undefined
            }
          />
        ) : selectedJobId ? (
          <SavedJobTracker
            jobId={selectedJobId}
            onClose={() => setSelectedJobId(null)}
            onRetry={(poolToRetry, paymentToRetry) => prefillRetry(poolToRetry, paymentToRetry)}
          />
        ) : null}
      </div>

      <Panel title="Your job history" description="All jobs submitted from this wallet, preserved across refreshes.">
        {history.status !== "ok" ? (
          <DataState status={history.status} />
        ) : history.data.length === 0 ? (
          <EmptyState illustration="empty" title="No jobs submitted yet" body="Jobs you submit from this wallet will appear here." />
        ) : (
          <div className={controls.tableScroll}>
            <table className={cn(controls.table, controls.cardTable)}>
              <thead>
                <tr>
                  <th scope="col">Pool</th>
                  <th scope="col">Job ID</th>
                  <th scope="col" className={controls.numeric}>Payment</th>
                  <th scope="col">Stage</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Tx</th>
                  <th scope="col" className={controls.numeric}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {history.data.map((item) => (
                  <tr key={item.jobId}>
                    <td data-label="Pool">
                      <span>{item.poolName}</span>{" "}
                      <span className={controls.muted}>({item.runeTicker})</span>
                    </td>
                    <td data-label="Job ID">
                      <CopyJobId jobId={item.jobId} short />
                    </td>
                    <td data-label="Payment" className={controls.numeric}>{formatNative(item.paymentWei)}</td>
                    <td data-label="Stage">
                      <span className={cn(controls.badge, item.stage === "anchored" || item.stage === "epoch_settled" ? controls.badgeOk : undefined)}>
                        {item.stage.replace("_", " ")}
                      </span>
                    </td>
                    <td data-label="Submitted">{formatTime(item.createdAt)}</td>
                    <td data-label="Tx">
                      <TxLink hash={item.submitTx} chain="robinhood" />
                    </td>
                    <td data-label="Actions" className={controls.numeric}>
                      <div className={controls.row}>
                        <button
                          type="button"
                          className={cn(controls.button, controls.secondary)}
                          onClick={() => setSelectedJobId(item.jobId)}
                        >
                          Track
                        </button>
                        {item.stage === "failed" && (
                          <button
                            type="button"
                            className={controls.button}
                            onClick={() => prefillRetry(item.poolId, item.paymentWei)}
                          >
                            Retry
                          </button>
                        )}
                        <Link href={appPagePath("receipts")} className={cn(controls.button, controls.secondary)}>
                          Receipt
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

function CopyJobId({ jobId, short = false }: { jobId: string; short?: boolean }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    await navigator.clipboard.writeText(jobId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <span className={controls.row}>
      <span className={controls.mono}>{short ? shortAddress(jobId) : jobId}</span>
      <button type="button" className={controls.chip} onClick={() => void onCopy()} aria-label={`Copy job ID ${jobId}`}>
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}

function SavedJobTracker({
  jobId,
  onClose,
  onRetry,
}: {
  jobId: string;
  onClose: () => void;
  onRetry: (poolId: string, paymentWei: string) => void;
}) {
  const status = useIndexer(["job", jobId], () => indexer.job(jobId), { refetchInterval: JOB_POLL_MS });
  const record = status.status === "ok" ? status.data : null;
  const failed = record?.stage === "failed";
  const network = stepStates(
    NETWORK_STAGES,
    completedThrough(NETWORK_STAGES, record && isNetworkStage(record.stage) ? record.stage : null),
    failed,
  );
  const steps: ProgressStep[] = [
    { id: "verify", label: submitCopy.steps.verify, state: "done" },
    { id: "encrypt", label: submitCopy.steps.encrypt, state: "done" },
    { id: "upload", label: submitCopy.steps.upload, state: "done" },
    {
      id: "escrow",
      label: submitCopy.steps.escrow,
      state: "done",
      link: record ? { label: shortLabel(record.submitTx), href: explorerTxUrl(record.submitTx) } : undefined,
    },
    { id: "running", label: submitCopy.steps.running, state: network.running, detail: failed ? submitCopy.errors.failed : undefined },
    { id: "receipt", label: submitCopy.steps.receipt, state: network.receipt_signed },
    { id: "settled", label: submitCopy.steps.settled, state: network.epoch_settled },
    { id: "anchored", label: submitCopy.steps.anchored, state: network.anchored },
  ];

  return (
    <Panel title={submitCopy.trackerTitle}>
      <p className={styles.jobId}>
        <span className={controls.muted}>{submitCopy.jobIdLabel}</span>
        <CopyJobId jobId={jobId} />
      </p>
      <ProgressSteps steps={steps} label={submitCopy.trackerLabel} />
      <div className={controls.row}>
        <Link href={appPagePath("receipts")} className={cn(controls.button, controls.secondary)}>
          {submitCopy.checkReceipt}
        </Link>
        {failed && record && (
          <button
            type="button"
            className={controls.button}
            onClick={() => onRetry(record.poolId, "100000000000000")}
          >
            Retry job
          </button>
        )}
        <button type="button" className={cn(controls.button, controls.secondary)} onClick={onClose}>
          Close
        </button>
      </div>
    </Panel>
  );
}

function JobTracker({ job, onRetry }: { job: ReturnType<typeof useJobSubmission>; onRetry?: () => void }) {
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

  const uploadDetail =
    job.phase === "uploading"
      ? submitCopy.signHint
      : job.error === "signature" || job.error === "uploadLimit" || job.error === "poolClosed" || job.error === "upload"
        ? submitCopy.errors[job.error]
        : undefined;

  const steps: ProgressStep[] = [
    {
      id: "verify",
      label: submitCopy.steps.verify,
      state: client.verifying,
      detail: job.error === "noKey" || job.error === "keyMismatch" ? submitCopy.errors[job.error] : undefined,
    },
    { id: "encrypt", label: submitCopy.steps.encrypt, state: client.encrypting, detail: job.error === "encrypt" ? submitCopy.errors.encrypt : undefined },
    { id: "upload", label: submitCopy.steps.upload, state: client.uploading, detail: uploadDetail },
    {
      id: "escrow",
      label: submitCopy.steps.escrow,
      state: client.escrow,
      detail: job.error === "rejected" || job.error === "failed" ? submitCopy.errors[job.error] : undefined,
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
          <CopyJobId jobId={job.jobId} />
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
        {(job.phase === "error" || failed) && onRetry && (
          <button type="button" className={controls.button} onClick={onRetry}>
            Retry job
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
  signature: "uploading",
  uploadLimit: "uploading",
  poolClosed: "uploading",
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
