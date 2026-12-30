"use client";

import { useMemo, useState } from "react";
import { formatEther } from "viem";
import type { PoolTradePoint } from "@shards256/types";
import { formatNative } from "@/lib/format";
import { EmptyState } from "../EmptyState";
import styles from "./PriceChart.module.css";

const WIDTH = 600;
const HEIGHT = 220;
const PAD_X = 10;
const PAD_Y = 14;

const TIMEFRAMES = [
  { label: "1m", ms: 60_000 },
  { label: "5m", ms: 5 * 60_000 },
  { label: "15m", ms: 15 * 60_000 },
  { label: "1h", ms: 60 * 60_000 },
] as const;

interface Candle {
  bucket: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

const priceNum = (wei: string): number => Number(formatEther(BigInt(wei)));

function buildCandles(trades: readonly PoolTradePoint[], bucketMs: number): Candle[] {
  const buckets = new Map<number, Candle>();
  for (const trade of trades) {
    const t = Date.parse(trade.time);
    const bucket = Math.floor(t / bucketMs) * bucketMs;
    const p = priceNum(trade.priceWei);
    const existing = buckets.get(bucket);
    if (!existing) {
      buckets.set(bucket, { bucket, open: p, high: p, low: p, close: p });
    } else {
      existing.high = Math.max(existing.high, p);
      existing.low = Math.min(existing.low, p);
      existing.close = p;
    }
  }
  return [...buckets.values()].sort((a, b) => a.bucket - b.bucket);
}

interface PriceChartProps {
  trades: readonly PoolTradePoint[];
  initialPriceWei: string;
  ticker: string;
  live: boolean;
}

export function PriceChart({ trades, initialPriceWei, ticker, live }: PriceChartProps) {
  const [mode, setMode] = useState<"line" | "candles">("candles");
  const [timeframeMs, setTimeframeMs] = useState<number>(TIMEFRAMES[1].ms);

  const candles = useMemo(() => buildCandles(trades, timeframeMs), [trades, timeframeMs]);

  const points = useMemo(() => {
    if (trades.length === 0) return [];
    const initial = priceNum(initialPriceWei);
    return [{ price: initial, time: trades[0].time }, ...trades.map((t) => ({ price: priceNum(t.priceWei), time: t.time }))];
  }, [trades, initialPriceWei]);

  const prices = mode === "candles" ? candles.flatMap((c) => [c.high, c.low]) : points.map((p) => p.price);
  const rawMin = prices.length ? Math.min(...prices) : priceNum(initialPriceWei);
  const rawMax = prices.length ? Math.max(...prices) : priceNum(initialPriceWei);
  const span = rawMax - rawMin || rawMax * 0.1 || 1e-12;
  const minP = Math.max(0, rawMin - span * 0.1);
  const maxP = rawMax + span * 0.1;

  const yOf = (p: number) => HEIGHT - PAD_Y - ((p - minP) / (maxP - minP || 1)) * (HEIGHT - PAD_Y * 2);

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbar}>
        <div className={styles.toggleGroup} role="group" aria-label="Chart type">
          <button type="button" className={styles.toggleBtn} aria-pressed={mode === "candles"} onClick={() => setMode("candles")}>
            Candlestick
          </button>
          <button type="button" className={styles.toggleBtn} aria-pressed={mode === "line"} onClick={() => setMode("line")}>
            Line
          </button>
        </div>
        {mode === "candles" && (
          <div className={styles.toggleGroup} role="group" aria-label="Candle timeframe">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.label}
                type="button"
                className={styles.toggleBtn}
                aria-pressed={timeframeMs === tf.ms}
                onClick={() => setTimeframeMs(tf.ms)}
              >
                {tf.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {trades.length === 0 ? (
        <EmptyState
          illustration="empty"
          title="No trades yet"
          body={
            live
              ? `Opening price is ${formatNative(initialPriceWei)}. Candlestick and line history appear once the first trade settles.`
              : "Trading opens once the Bitcoin Rune etch is confirmed."
          }
        />
      ) : mode === "line" ? (
        <figure className={styles.figure}>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={styles.chart} role="img" aria-label={`${ticker} line price chart`}>
            <path
              d={points
                .map((pt, idx) => {
                  const x = PAD_X + (idx / Math.max(1, points.length - 1)) * (WIDTH - PAD_X * 2);
                  return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${yOf(pt.price).toFixed(1)}`;
                })
                .join(" ")}
              className={styles.line}
            />
          </svg>
          <figcaption className={styles.caption}>
            <span>{trades.length} trades</span>
            <span>Latest: {formatNative(trades[trades.length - 1].priceWei)}</span>
          </figcaption>
        </figure>
      ) : (
        <figure className={styles.figure}>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={styles.chart} role="img" aria-label={`${ticker} candlestick price chart`}>
            {candles.map((candle, idx) => {
              const slot = (WIDTH - PAD_X * 2) / Math.max(candles.length, 1);
              const cx = PAD_X + slot * idx + slot / 2;
              const bodyWidth = Math.max(4, Math.min(18, slot * 0.6));
              const yHigh = yOf(candle.high);
              const yLow = yOf(candle.low);
              const yOpen = yOf(candle.open);
              const yClose = yOf(candle.close);
              const up = candle.close >= candle.open;
              const top = Math.min(yOpen, yClose);
              const height = Math.max(2, Math.abs(yOpen - yClose));
              return (
                <g key={candle.bucket} className={up ? styles.candleUp : styles.candleDown}>
                  <line x1={cx} x2={cx} y1={yHigh} y2={yLow} className={styles.wick} />
                  <rect x={cx - bodyWidth / 2} y={top} width={bodyWidth} height={height} rx={1} className={styles.body} />
                </g>
              );
            })}
          </svg>
          <figcaption className={styles.caption}>
            <span>{candles.length} candles</span>
            <span>Latest: {formatNative(trades[trades.length - 1].priceWei)}</span>
          </figcaption>
        </figure>
      )}
    </div>
  );
}
