"use client";

import { operatorStakingAbi } from "@shards256/contracts-sdk";
import { useState, type FormEvent } from "react";
import { formatUnits, type Address } from "viem";
import { useBalance } from "wagmi";
import { networkConfig } from "@/config/network";
import { operatorCopy, tradeCopy } from "@/content/apps";
import { parseAmount } from "@/lib/contracts/trade";
import { formatAmount, formatNative, nativeSymbol } from "@/lib/format";
import { cn } from "@/lib/cn";
import { ActionButton } from "../ActionButton";
import { ActionResult } from "../ActionResult";
import { Panel } from "../Panel";
import controls from "../controls.module.css";
import { useLaunchAction } from "./useLaunchAction";
import type { LaunchState } from "./useLaunchState";

const { stake: copy } = operatorCopy;
const { decimals } = networkConfig.chain.nativeCurrency;
const SECONDS_PER_DAY = 86_400;

interface StakeFormProps {
  staking: Address;
  account: Address;
  state: LaunchState;
}

/** Deposits what is missing up to the minimum stake, or more. */
export function StakeForm({ staking, account, state }: StakeFormProps) {
  const missing = state.minimumStake - state.bondedStake;
  const [input, setInput] = useState(() => formatUnits(missing, decimals));
  const { data: balance } = useBalance({ address: account });
  const action = useLaunchAction();
  const { amount, error } = parseAmount(input, decimals);

  const problem =
    error === "tooManyDecimals"
      ? tradeCopy.errors.tooManyDecimals(decimals)
      : error
        ? tradeCopy.errors[error]
        : amount === null || amount < missing
          ? copy.minimum(formatNative(missing.toString()))
          : balance && amount > balance.value
            ? tradeCopy.errors.balance
            : null;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (amount === null || problem) return;
    action.writeContract({ address: staking, abi: operatorStakingAbi, functionName: "deposit", value: amount });
  };

  return (
    <Panel title={copy.title} description={copy.body}>
      <form className={controls.stack} onSubmit={onSubmit} noValidate>
        <dl className={controls.pairs}>
          {[
            { label: copy.required, value: formatNative(state.minimumStake.toString()) },
            { label: copy.bonded, value: formatNative(state.bondedStake.toString()) },
            { label: copy.unbonding, value: copy.days(Math.ceil(state.unbondingSeconds / SECONDS_PER_DAY)) },
          ].map((row) => (
            <div key={row.label} className={controls.pair}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        <label className={controls.field}>
          <span className={controls.label}>{copy.amount(nativeSymbol)}</span>
          <input
            className={cn(controls.input, controls.mono)}
            inputMode="decimal"
            autoComplete="off"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          {balance && <span className={controls.hint}>{tradeCopy.balance(formatAmount(balance.value, decimals), nativeSymbol)}</span>}
        </label>
        {problem && (
          <p className={cn(controls.hint, controls.error)} role="alert">
            {problem}
          </p>
        )}
        <ActionButton state={action.state} label={copy.submit} disabled={problem !== null || !balance} />
        <ActionResult state={action.state} hash={action.hash} errorMessage={action.errorMessage} />
      </form>
    </Panel>
  );
}
