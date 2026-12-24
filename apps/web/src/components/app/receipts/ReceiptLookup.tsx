"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { poolPath } from "@/config/routes";
import { receiptsCopy } from "@/content/apps";
import { indexer } from "@/lib/indexer/client";
import type { Receipt } from "@shards256/types";
import { useIndexer } from "@/lib/indexer/useIndexer";
import { formatNumber, shortAddress } from "@/lib/format";
import { cn } from "@/lib/cn";
import { BYTES32_LENGTH, isBytes32 } from "@/lib/validation";
import { DataState } from "../DataState";
import { Panel } from "../Panel";
import { TxLink } from "../TxLink";
import controls from "../controls.module.css";
import { OpenResult } from "./OpenResult";
import { ReceiptChecks } from "./ReceiptChecks";

export function ReceiptLookup() {
  const [query, setQuery] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const receipt = useIndexer(["receipt", jobId], () => indexer.receipt(jobId ?? ""), { enabled: Boolean(jobId) });

  const [invalid, setInvalid] = useState(false);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = query.trim();
    const valid = isBytes32(value);
    setInvalid(!valid);
    if (valid) setJobId(value.toLowerCase());
  };

  return (
    <div className={controls.stack}>
      <form className={cn(controls.row, controls.rowEnd)} onSubmit={onSubmit} role="search">
        <label className={cn(controls.field, controls.grow)}>
          <span className={controls.label}>{receiptsCopy.searchLabel}</span>
          <input
            className={cn(controls.input, controls.mono)}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setInvalid(false);
            }}
            aria-invalid={invalid}
            aria-describedby={invalid ? "job-id-error" : undefined}
            maxLength={BYTES32_LENGTH}
            placeholder={receiptsCopy.searchPlaceholder}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <button type="submit" className={controls.button} disabled={!query.trim()}>
          {receiptsCopy.search}
        </button>
      </form>
      {invalid && (
        <p id="job-id-error" className={cn(controls.hint, controls.error)} role="alert">
          {receiptsCopy.invalid}
        </p>
      )}

      {jobId &&
        (receipt.status === "ok" ? (
          <ReceiptView jobId={jobId} receipt={receipt.data} />
        ) : (
          <DataState status={receipt.status} notFound={receiptsCopy.notFound} />
        ))}
    </div>
  );
}

function ReceiptView({ jobId, receipt }: { jobId: string; receipt: Receipt }) {
  const { rows } = receiptsCopy;
  const { body, epoch, bitcoinAnchorTx } = receipt.signed;
  return (
    <div className={controls.columns}>
      <Panel title={receiptsCopy.detailsTitle}>
        <dl className={controls.pairs}>
          <div className={controls.pair}>
            <dt>{rows.pool}</dt>
            <dd>
              <Link href={poolPath(body.poolId)}>{shortAddress(body.poolId)}</Link>
            </dd>
          </div>
          <div className={controls.pair}>
            <dt>{rows.epoch}</dt>
            <dd>{epoch === null ? receiptsCopy.pending : formatNumber(epoch.number)}</dd>
          </div>
          <div className={controls.pair}>
            <dt>{rows.gpuTime}</dt>
            <dd>{formatNumber(body.gpuSeconds)} s</dd>
          </div>
          {(["inputHash", "outputHash", "attestationDigest"] as const).map((field) => (
            <div key={field} className={controls.pair}>
              <dt>{rows[field]}</dt>
              <dd className={controls.mono}>{body[field]}</dd>
            </div>
          ))}
          <div className={controls.pair}>
            <dt>{rows.epochRoot}</dt>
            <dd className={controls.mono}>{receipt.epochRoot ?? receiptsCopy.pending}</dd>
          </div>
          <div className={controls.pair}>
            <dt>{rows.settlement}</dt>
            <dd>
              <TxLink hash={receipt.settlementTx} chain="robinhood" />
            </dd>
          </div>
          <div className={controls.pair}>
            <dt>{rows.anchor}</dt>
            <dd>
              <TxLink hash={bitcoinAnchorTx} chain="bitcoin" />
            </dd>
          </div>
        </dl>
      </Panel>

      <div className={controls.stack}>
        <ReceiptChecks jobId={jobId} receipt={receipt.signed} />
        <OpenResult key={jobId} jobId={jobId} receipt={receipt.signed} />
      </div>
    </div>
  );
}
