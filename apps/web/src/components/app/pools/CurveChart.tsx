import type { CurvePoint } from "@shards256/types";
import { formatNative, formatNumber, formatPercent } from "@/lib/format";
import styles from "./CurveChart.module.css";

interface CurveChartProps {
  points: readonly CurvePoint[];
  /** Share of the curve already sold, 0 to 1. */
  progress: number;
  label: string;
}

/** Bonding curve progress bar showing share sold and supply/price bounds. */
export function CurveChart({ points, progress, label }: CurveChartProps) {
  if (points.length < 2) return null;

  const percent = Math.min(100, Math.max(0, Math.round(progress * 100)));
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <span className={styles.title}>{formatPercent(progress, 0)} sold</span>
        <span className={styles.range}>
          {formatNative(first.priceWei)} → {formatNative(last.priceWei)}
        </span>
      </div>
      <div className={styles.track} role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className={styles.fill} style={{ width: `${percent}%` }} />
      </div>
      <div className={styles.caption}>
        <span>0 supply</span>
        <span>{formatNumber(last.supply)} total supply</span>
      </div>
    </div>
  );
}
