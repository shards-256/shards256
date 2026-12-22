"use client";

import { useState, type FormEvent } from "react";
import { parseEther, type Address } from "viem";
import { contractAddresses, explorerTxUrl } from "@/config/network";
import { tradeCopy } from "@/content/apps";
import { bondingCurveAbi, privacyPoolAbi } from "@/lib/contracts/abis";
import { useContractAction, type ActionState } from "@/lib/contracts/useContractAction";
import { formatPercent, nativeSymbol } from "@/lib/format";
import { cn } from "@/lib/cn";
import { WalletGate } from "../WalletGate";
import controls from "../controls.module.css";
import styles from "./TradePanel.module.css";

type Side = "buy" | "sell";

const BASIS_POINTS = 10_000n;
const WEI_PER_UNIT = 10n ** 18n;

/** Lowest acceptable output after slippage, from the curve price. */
const minOutput = (side: Side, amount: bigint, priceWei: bigint, slippage: number): bigint => {
  const expected = side === "buy" ? (amount * WEI_PER_UNIT) / priceWei : (amount * priceWei) / WEI_PER_UNIT;
  return (expected * (BASIS_POINTS - BigInt(Math.round(slippage * Number(BASIS_POINTS))))) / BASIS_POINTS;
};

const parseAmount = (value: string): bigint | null => {
  try {
    const amount = parseEther(value);
    return amount > 0n ? amount : null;
  } catch {
    return null;
  }
};

interface TradePanelProps {
  curveAddress: Address;
  priceWei: string;
}

export function TradePanel({ curveAddress, priceWei }: TradePanelProps) {
  const [side, setSide] = useState<Side>("buy");
  const [amountInput, setAmountInput] = useState("");
  const [slippage, setSlippage] = useState<number>(tradeCopy.slippageOptions[1]);
  const [isPrivate, setIsPrivate] = useState(false);
  const action = useContractAction();

  const amount = parseAmount(amountInput);
  const busy = action.state === "signing" || action.state === "confirming";
  const privateAvailable = side === "buy" && Boolean(contractAddresses.privacyPool);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!amount) return;
    const minOut = minOutput(side, amount, BigInt(priceWei), slippage);

    if (side === "sell") {
      action.writeContract({ address: curveAddress, abi: bondingCurveAbi, functionName: "sell", args: [amount, minOut] });
    } else if (isPrivate && contractAddresses.privacyPool) {
      action.writeContract({
        address: contractAddresses.privacyPool,
        abi: privacyPoolAbi,
        functionName: "buyPrivately",
        args: [curveAddress, minOut],
        value: amount,
      });
    } else {
      action.writeContract({ address: curveAddress, abi: bondingCurveAbi, functionName: "buy", args: [minOut], value: amount });
    }
  };

  const switchSide = (next: Side) => {
    setSide(next);
    action.reset();
  };

  return (
    <section className={styles.panel} aria-label={tradeCopy.title}>
      <div className={styles.tabs} role="tablist">
        {(["buy", "sell"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={side === option}
            className={cn(styles.tab, side === option && styles.tabActive)}
            onClick={() => switchSide(option)}
          >
            {tradeCopy[option]}
          </button>
        ))}
      </div>

      <WalletGate>
        {() => (
          <form className={controls.stack} onSubmit={onSubmit}>
            <label className={controls.field}>
              <span className={controls.label}>{tradeCopy.amountLabel[side](nativeSymbol)}</span>
              <input
                className={cn(controls.input, controls.mono)}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.0"
                value={amountInput}
                onChange={(event) => setAmountInput(event.target.value)}
              />
            </label>

            <div className={controls.field}>
              <span className={controls.label}>{tradeCopy.slippageLabel}</span>
              <div className={controls.chips} role="group" aria-label={tradeCopy.slippageLabel}>
                {tradeCopy.slippageOptions.map((option) => (
                  <button key={option} type="button" className={controls.chip} aria-pressed={slippage === option} onClick={() => setSlippage(option)}>
                    {formatPercent(option)}
                  </button>
                ))}
              </div>
            </div>

            {privateAvailable && (
              <label className={styles.checkbox}>
                <input type="checkbox" checked={isPrivate} onChange={(event) => setIsPrivate(event.target.checked)} />
                <span>
                  {tradeCopy.privateLabel}
                  <span className={controls.hint}>{tradeCopy.privateHint}</span>
                </span>
              </label>
            )}

            <button type="submit" className={cn(controls.button, controls.block)} disabled={!amount || busy}>
              {action.state === "signing" ? tradeCopy.pending : action.state === "confirming" ? tradeCopy.confirming : tradeCopy.submit[side]}
            </button>

            <TradeResult state={action.state} hash={action.hash} />
          </form>
        )}
      </WalletGate>
    </section>
  );
}

function TradeResult({ state, hash }: { state: ActionState; hash?: string }) {
  if (state === "success" || state === "error" || state === "rejected") {
    const failed = state !== "success";
    return (
      <p className={cn(controls.note, failed && controls.error)} role={failed ? "alert" : "status"}>
        {state === "success" ? tradeCopy.success : state === "rejected" ? tradeCopy.rejected : tradeCopy.failed}{" "}
        {hash && (
          <a href={explorerTxUrl(hash)} target="_blank" rel="noopener noreferrer">
            {tradeCopy.viewTx}
          </a>
        )}
      </p>
    );
  }
  return null;
}
