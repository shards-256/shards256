"use client";

import { operatorStakingAbi } from "@shards256/contracts-sdk";
import { sha256Hex } from "@shards256/crypto";
import type { SlashCase } from "@shards256/types";
import { useState, type FormEvent } from "react";
import { stringToBytes, type Address } from "viem";
import { operatorCopy } from "@/content/apps";
import { cn } from "@/lib/cn";
import { downloadBlob } from "@/lib/dom";
import { formatNative, formatTime } from "@/lib/format";
import { ActionButton } from "../ActionButton";
import { ActionResult } from "../ActionResult";
import { Panel } from "../Panel";
import controls from "../controls.module.css";
import { useLaunchAction } from "./useLaunchAction";

const { slashes: copy } = operatorCopy;

/** These can still take stake. */
export const isOpenSlash = ({ status }: SlashCase): boolean => status === "pending" || status === "proposed" || status === "contested" || status === "upheld";

export function SlashCases({ cases, staking }: { cases: readonly SlashCase[]; staking: Address }) {
  return cases.map((item) => <CasePanel key={item.jobId} item={item} staking={staking} />);
}

function CasePanel({ item, staking }: { item: SlashCase; staking: Address }) {
  const rows = [
    { label: copy.status, value: copy.statuses[item.status] },
    { label: copy.job, value: item.jobId, mono: true },
    { label: copy.amount, value: item.amountWei && formatNative(item.amountWei) },
    { label: copy.contestUntil, value: item.status === "proposed" && item.phaseEndsAt && formatTime(item.phaseEndsAt) },
    { label: copy.decisionUntil, value: item.status === "contested" && item.phaseEndsAt && formatTime(item.phaseEndsAt) },
  ].filter((row) => row.value);

  return (
    <Panel
      title={copy.reasons[item.reason]}
      actions={
        <button
          type="button"
          className={cn(controls.button, controls.secondary)}
          // The exact bytes: another line break would change the hash.
          onClick={() => downloadBlob(copy.evidenceFile(item.jobId), new Blob([item.evidence], { type: "application/json" }))}
        >
          {copy.evidence}
        </button>
      }
    >
      <div className={controls.stack}>
        <dl className={controls.pairs}>
          {rows.map((row) => (
            <div key={row.label} className={controls.pair}>
              <dt>{row.label}</dt>
              <dd className={cn(row.mono && controls.mono)}>{row.value}</dd>
            </div>
          ))}
        </dl>
        {item.status === "proposed" && item.caseId && <ContestForm caseId={item.caseId} staking={staking} />}
      </div>
    </Panel>
  );
}

/** Only the hash goes onchain, so the operator has to send the text itself to the team. */
function ContestForm({ caseId, staking }: { caseId: string; staking: Address }) {
  const [statement, setStatement] = useState("");
  const action = useLaunchAction();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!statement.trim()) return;
    downloadBlob(copy.statementFile(caseId), new Blob([statement], { type: "text/plain" }));
    action.writeContract({
      address: staking,
      abi: operatorStakingAbi,
      functionName: "contestSlash",
      args: [BigInt(caseId), sha256Hex(stringToBytes(statement))],
    });
  };

  return (
    <form className={controls.stack} onSubmit={onSubmit}>
      <label className={controls.field}>
        <span className={controls.label}>{copy.statement}</span>
        <textarea className={cn(controls.input, controls.textarea)} rows={4} value={statement} onChange={(event) => setStatement(event.target.value)} />
        <span className={controls.hint}>{copy.statementHint}</span>
      </label>
      <ActionButton state={action.state} label={copy.contest} disabled={!statement.trim()} />
      <ActionResult state={action.state} hash={action.hash} errorMessage={action.errorMessage} success={copy.contested} />
    </form>
  );
}
