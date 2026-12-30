"use client";

import { useState } from "react";
import { formatUnits } from "viem";
import type { EpochRecord, PoolHolder, PoolTradePoint } from "@shards256/types";
import { explorerAddressUrl } from "@/config/network";
import { poolCopy } from "@/content/apps";
import { formatAmount, formatNative, formatNumber, formatPercent, nativeSymbol, shortAddress } from "@/lib/format";
import { cn } from "@/lib/cn";
import { EmptyState } from "../EmptyState";
import { TxLink } from "../TxLink";
import controls from "../controls.module.css";

type ActivityTab = "trades" | "holders" | "epochs";

interface PoolActivityProps {
  trades: readonly PoolTradePoint[];
  holders: readonly PoolHolder[];
  epochs: readonly EpochRecord[];
  divisibility: number;
  ticker: string;
  supply: string;
}

export function PoolActivity({ trades, holders, epochs, divisibility, ticker, supply }: PoolActivityProps) {
  const [tab, setTab] = useState<ActivityTab>("trades");
  const columns = poolCopy.epochColumns;
  const recentTrades = [...trades].reverse();
  const totalSupply = BigInt(supply) * 10n ** BigInt(divisibility);

  return (
    <div className={controls.stack}>
      <div className={controls.chips} role="tablist" aria-label="Pool activity">
        {(
          [
            { id: "trades", label: `Trades (${trades.length})` },
            { id: "holders", label: `Holders (${holders.length})` },
            { id: "epochs", label: `Epochs (${epochs.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={controls.chip}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "trades" &&
        (recentTrades.length === 0 ? (
          <EmptyState illustration="empty" title="No trades yet" body="Buys and sells on the bonding curve will appear here." />
        ) : (
          <div className={controls.tableScroll}>
            <table className={cn(controls.table, controls.cardTable)}>
              <thead>
                <tr>
                  <th scope="col">Side</th>
                  <th scope="col" className={controls.numeric}>{ticker}</th>
                  <th scope="col" className={controls.numeric}>{nativeSymbol}</th>
                  <th scope="col">Trader</th>
                  <th scope="col">Tx</th>
                </tr>
              </thead>
              <tbody>
                {recentTrades.map((trade) => (
                  <tr key={trade.txHash}>
                    <td data-label="Side">
                      <span className={cn(controls.badge, trade.side === "buy" ? controls.badgeOk : undefined)}>
                        {trade.side === "buy" ? "Buy" : "Sell"}
                      </span>
                    </td>
                    <td data-label={ticker} className={controls.numeric}>
                      {formatAmount(BigInt(trade.runeAmount), divisibility)}
                    </td>
                    <td data-label={nativeSymbol} className={controls.numeric}>
                      {formatNative(trade.weiAmount)}
                    </td>
                    <td data-label="Trader">
                      <a href={explorerAddressUrl(trade.trader)} target="_blank" rel="noopener noreferrer" className={controls.mono}>
                        {shortAddress(trade.trader)}
                      </a>
                    </td>
                    <td data-label="Tx">
                      <TxLink hash={trade.txHash} chain="robinhood" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "holders" &&
        (holders.length === 0 ? (
          <EmptyState illustration="empty" title="No holders yet" body="Token holders appear here after the first curve purchase." />
        ) : (
          <div className={controls.tableScroll}>
            <table className={cn(controls.table, controls.cardTable)}>
              <thead>
                <tr>
                  <th scope="col">Holder</th>
                  <th scope="col" className={controls.numeric}>Balance ({ticker})</th>
                  <th scope="col" className={controls.numeric}>Share</th>
                </tr>
              </thead>
              <tbody>
                {holders.map((holder) => {
                  const share = totalSupply > 0n ? Number((BigInt(holder.balance) * 10_000n) / totalSupply) / 10_000 : 0;
                  return (
                    <tr key={holder.address}>
                      <td data-label="Holder">
                        <a href={explorerAddressUrl(holder.address)} target="_blank" rel="noopener noreferrer" className={controls.mono}>
                          {shortAddress(holder.address)}
                        </a>
                      </td>
                      <td data-label={`Balance (${ticker})`} className={controls.numeric}>
                        {formatUnits(BigInt(holder.balance), divisibility)}
                      </td>
                      <td data-label="Share" className={controls.numeric}>
                        {formatPercent(share, 2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "epochs" &&
        (epochs.length === 0 ? (
          <EmptyState illustration="empty" title="No payout rounds yet" body={poolCopy.noEpochs} />
        ) : (
          <div className={controls.tableScroll}>
            <table className={cn(controls.table, controls.cardTable)}>
              <thead>
                <tr>
                  <th scope="col">{columns.epoch}</th>
                  <th scope="col" className={controls.numeric}>{columns.jobs}</th>
                  <th scope="col" className={controls.numeric}>{columns.revenue}</th>
                  <th scope="col">{columns.settlement}</th>
                  <th scope="col">{columns.anchor}</th>
                </tr>
              </thead>
              <tbody>
                {epochs.map((epoch) => (
                  <tr key={epoch.epoch}>
                    <td data-label={columns.epoch}>{formatNumber(epoch.epoch)}</td>
                    <td data-label={columns.jobs} className={controls.numeric}>{formatNumber(epoch.jobs)}</td>
                    <td data-label={columns.revenue} className={controls.numeric}>{formatNative(epoch.revenueWei)}</td>
                    <td data-label={columns.settlement}>
                      <TxLink hash={epoch.settlementTx} chain="robinhood" />
                    </td>
                    <td data-label={columns.anchor}>
                      <TxLink hash={epoch.bitcoinAnchorTx} chain="bitcoin" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}
