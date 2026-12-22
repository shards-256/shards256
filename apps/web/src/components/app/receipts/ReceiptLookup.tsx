"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { poolPath } from "@/config/routes";
import { receiptsCopy } from "@/content/apps";
import { indexer } from "@/lib/indexer/client";
import type { Receipt, ReceiptCheck } from "@/lib/indexer/types";
import { useIndexer } from "@/lib/indexer/useIndexer";
import { formatNumber, shortAddress } from "@/lib/format";
import { cn } from "@/lib/cn";
import { BYTES32_LENGTH, isBytes32 } from "@/lib/validation";
import { DataState } from "../DataState";
import { Panel } from "../Panel";
import { TxLink } from "../TxLink";
import controls from "../controls.module.css";
import styles from "./ReceiptLookup.module.css";

const CHECK_ORDER: ReadonlyArray<keyof ReceiptCheck> = ["mldsaValid", "ecdsaValid", "inEpochRoot", "anchored"];

/** Settlement checks are pending, not failed, until the epoch settles. */
const checkResult = (receipt: Receipt, check: keyof ReceiptCheck): "pass" | "fail" | "pending" => {
  if (receipt.checks[check]) return "pass";
  if ((check === "inEpochRoot" && receipt.epoch === null) || (check === "anchored" && !receipt.bitcoinAnchorTx)) return "pending";
  return "fail";
};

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
          <ReceiptView receipt={receipt.data} />
        ) : (
          <DataState status={receipt.status} notFound={receiptsCopy.notFound} />
        ))}
    </div>
  );
}

function ReceiptView({ receipt }: { receipt: Receipt }) {
  const { rows } = receiptsCopy;
  return (
    <div className={controls.columns}>
      <Panel title={receiptsCopy.detailsTitle}>
        <dl className={controls.pairs}>
          <div className={controls.pair}>
            <dt>{rows.pool}</dt>
            <dd>
              <Link href={poolPath(receipt.poolId)}>{shortAddress(receipt.poolId)}</Link>
            </dd>
          </div>
          <div className={controls.pair}>
            <dt>{rows.epoch}</dt>
            <dd>{receipt.epoch === null ? receiptsCopy.pending : formatNumber(receipt.epoch)}</dd>
          </div>
          <div className={controls.pair}>
            <dt>{rows.gpuTime}</dt>
            <dd>{formatNumber(receipt.gpuSeconds)} s</dd>
          </div>
          {(["inputHash", "outputHash", "attestationDigest"] as const).map((field) => (
            <div key={field} className={controls.pair}>
              <dt>{rows[field]}</dt>
              <dd className={controls.mono}>{receipt[field]}</dd>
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
              <TxLink hash={receipt.bitcoinAnchorTx} chain="bitcoin" />
            </dd>
          </div>
        </dl>
      </Panel>

      <Panel title={receiptsCopy.checksTitle}>
        <ul className={styles.checks}>
          {CHECK_ORDER.map((check) => {
            const result = checkResult(receipt, check);
            return (
              <li key={check} className={styles.check}>
                <span>{receiptsCopy.checks[check]}</span>
                <span className={cn(controls.badge, result === "pass" && controls.badgeOk, result === "fail" && styles.fail)}>
                  {receiptsCopy[result]}
                </span>
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );
}
