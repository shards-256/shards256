"use client";

import { ethTradeRouterAbi } from "@shards256/contracts-sdk";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { erc20Abi, formatUnits, type Address } from "viem";
import { useBalance, usePublicClient, useReadContracts } from "wagmi";
import { contractAddresses, networkConfig } from "@/config/network";
import { actionCopy, tradeCopy } from "@/content/apps";
import { minimumOutput, parseAmount } from "@/lib/contracts/trade";
import { useContractAction } from "@/lib/contracts/useContractAction";
import { useCurveClosed, useTradeQuote, type Side } from "@/lib/contracts/useTradeQuote";
import { formatAmount, formatPercent, nativeSymbol } from "@/lib/format";
import { cn } from "@/lib/cn";
import { ActionResult } from "../ActionResult";
import { ComingSoon } from "../ComingSoon";
import { WalletGate } from "../WalletGate";
import controls from "../controls.module.css";
import styles from "./TradePanel.module.css";

const AMOUNT_PRESETS = [
  { label: "25%", pct: 25n },
  { label: "50%", pct: 50n },
  { label: "75%", pct: 75n },
  { label: "Max", pct: 100n },
] as const;
const BUY_GAS_RESERVE_WEI = 200_000_000_000_000n; // 0.0002 ETH buffer for L2 gas on Max buy

function presetAmount(balance: bigint, pct: bigint, isBuy: boolean): bigint {
  if (pct === 100n && isBuy && balance > BUY_GAS_RESERVE_WEI) return balance - BUY_GAS_RESERVE_WEI;
  return (balance * pct) / 100n;
}

/** Time a signed trade stays valid while it waits for the network. */
const TRADE_DEADLINE_SECONDS = 600n;
/** The API serves a trade a few seconds after the network confirms it. */
const INDEX_DELAY_MS = 6_000;
const NATIVE_DECIMALS = networkConfig.chain.nativeCurrency.decimals;

interface TradePanelProps {
  curve: Address;
  rune: Address;
  /** Decimals of the Rune. */
  divisibility: number;
  ticker: string;
}

export function TradePanel(props: TradePanelProps) {
  const [side, setSide] = useState<Side>("buy");
  const router = contractAddresses.ethTradeRouter;
  if (!router) return <ComingSoon />;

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
            onClick={() => setSide(option)}
          >
            {tradeCopy[option]}
          </button>
        ))}
      </div>

      {/* The key gives each side its own amount and transaction state. */}
      <WalletGate>{(account) => <TradeForm key={`${side}-${account}`} {...props} side={side} router={router} account={account} />}</WalletGate>
    </section>
  );
}

interface TradeFormProps extends TradePanelProps {
  side: Side;
  router: Address;
  account: Address;
}

function TradeForm({ curve, rune, divisibility, ticker, side, router, account }: TradeFormProps) {
  const isBuy = side === "buy";
  const [amountInput, setAmountInput] = useState("");
  const [slippage, setSlippage] = useState<number>(networkConfig.defaultSlippage);
  const queryClient = useQueryClient();
  const { refresh } = useRouter();
  const client = usePublicClient();
  const approval = useContractAction();
  const trade = useContractAction();

  const native = useBalance({ address: account });
  const { data: token } = useReadContracts({
    contracts: [
      { address: rune, abi: erc20Abi, functionName: "balanceOf", args: [account] },
      { address: rune, abi: erc20Abi, functionName: "allowance", args: [account, router] },
    ],
  });
  const balance = isBuy ? native.data?.value : token?.[0].result;
  const allowance = token?.[1].result;

  const input = { symbol: isBuy ? nativeSymbol : ticker, decimals: isBuy ? NATIVE_DECIMALS : divisibility };
  const output = { symbol: isBuy ? ticker : nativeSymbol, decimals: isBuy ? divisibility : NATIVE_DECIMALS };
  const { amount, error: amountError } = parseAmount(amountInput, input.decimals);
  const { quote, error: quoteError } = useTradeQuote(curve, side, amount);
  const closed = useCurveClosed(curve, rune);

  const overBalance = amount !== null && balance !== undefined && amount > balance;
  const needsApproval = !isBuy && amount !== null && allowance !== undefined && allowance < amount;
  // Submitting resets the trade, so until it starts, the approval is the current step.
  const active = trade.state === "idle" ? approval : trade;
  const busy = active.state === "signing" || active.state === "confirming";
  const ready = amount !== null && balance !== undefined && quote !== null && !overBalance && !closed && !busy && (isBuy || allowance !== undefined);

  // Balances, the allowance and the quote are out of date after each confirmed transaction.
  const settled = approval.state === "success" || trade.state === "success";
  useEffect(() => {
    if (settled) void queryClient.invalidateQueries();
  }, [settled, approval.hash, trade.hash, queryClient]);

  // The price and the curve on this page come from the API.
  const tradeSettled = trade.state === "success";
  useEffect(() => {
    if (!tradeSettled) return;
    const timer = setTimeout(refresh, INDEX_DELAY_MS);
    return () => clearTimeout(timer);
  }, [tradeSettled, trade.hash, refresh]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || !client) return;
    trade.reset();
    if (needsApproval) {
      approval.writeContract({ address: rune, abi: erc20Abi, functionName: "approve", args: [router, amount] });
      return;
    }
    const minimum = minimumOutput(quote.output, slippage);
    // The contract compares the deadline with the block time, so the clock of this device does not matter.
    const { timestamp } = await client.getBlock();
    const deadline = timestamp + TRADE_DEADLINE_SECONDS;
    if (isBuy) {
      trade.writeContract({ address: router, abi: ethTradeRouterAbi, functionName: "buy", args: [curve, minimum, deadline], value: amount });
    } else {
      trade.writeContract({ address: router, abi: ethTradeRouterAbi, functionName: "sell", args: [curve, amount, minimum, deadline] });
    }
  };

  const problem = closed
    ? tradeCopy.closed[closed]
    : amountError === "tooManyDecimals"
      ? tradeCopy.errors.tooManyDecimals(input.decimals)
      : amountError
        ? tradeCopy.errors[amountError]
        : overBalance
          ? tradeCopy.errors.balance
          : quoteError
            ? tradeCopy.errors[quoteError]
            : null;

  return (
    <form className={controls.stack} onSubmit={(event) => void onSubmit(event)}>
      <label className={controls.field}>
        <span className={controls.label}>{tradeCopy.amountLabel(input.symbol)}</span>
        <input
          className={cn(controls.input, controls.mono)}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.0"
          value={amountInput}
          disabled={busy}
          onChange={(event) => setAmountInput(event.target.value)}
        />
        {balance !== undefined && <span className={controls.hint}>{tradeCopy.balance(formatAmount(balance, input.decimals), input.symbol)}</span>}
      </label>

      {balance !== undefined && balance > 0n && (
        <div className={controls.chips} role="group" aria-label="Amount presets">
          {AMOUNT_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={controls.chip}
              disabled={busy}
              onClick={() => setAmountInput(formatUnits(presetAmount(balance, preset.pct, isBuy), input.decimals))}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}

      <div className={controls.field}>
        <span className={controls.label}>{tradeCopy.slippageLabel}</span>
        <div className={controls.chips} role="group" aria-label={tradeCopy.slippageLabel}>
          {networkConfig.slippageOptions.map((option) => (
            <button key={option} type="button" className={controls.chip} aria-pressed={slippage === option} onClick={() => setSlippage(option)}>
              {formatPercent(option)}
            </button>
          ))}
        </div>
      </div>

      <label className={controls.field}>
        <span className={controls.label}>You receive (estimated)</span>
        <input
          className={cn(controls.input, controls.mono)}
          readOnly
          tabIndex={-1}
          value={
            quote
              ? `${formatAmount(quote.output, output.decimals)} ${output.symbol}`
              : amount !== null
                ? tradeCopy.quoting
                : `0.0 ${output.symbol}`
          }
        />
      </label>

      {problem ? (
        <p className={cn(controls.hint, controls.error)} role="alert">
          {problem}
        </p>
      ) : quote ? (
        <dl className={controls.pairs}>
          {[
            { label: tradeCopy.quote.minimum, value: `${formatAmount(minimumOutput(quote.output, slippage), output.decimals)} ${output.symbol}` },
            { label: tradeCopy.quote.fee, value: `${formatAmount(quote.fee, NATIVE_DECIMALS)} ${nativeSymbol}` },
          ].map((row) => (
            <div key={row.label} className={controls.pair}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {needsApproval && !problem && <p className={controls.hint}>{tradeCopy.approveHint}</p>}
      <button type="submit" className={cn(controls.button, controls.block)} disabled={!ready}>
        {active.state === "signing"
          ? actionCopy.pending
          : active.state === "confirming"
            ? actionCopy.confirming
            : needsApproval
              ? tradeCopy.approve(ticker)
              : tradeCopy.submit[side]}
      </button>

      {/* A finished approval is only a step, so it shows no success message. */}
      <ActionResult
        state={active === approval && approval.state === "success" ? "idle" : active.state}
        hash={active.hash}
        errorMessage={active.errorMessage}
        success={tradeCopy.success}
      />
    </form>
  );
}
