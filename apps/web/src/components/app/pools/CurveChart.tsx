import { formatEther } from "viem";
import type { CurvePoint } from "@/lib/indexer/types";
import { formatNative, formatNumber, formatPercent } from "@/lib/format";
import styles from "./CurveChart.module.css";

const WIDTH = 600;
const HEIGHT = 220;
const PAD = 8;

const priceOf = (point: CurvePoint) => Number(formatEther(BigInt(point.priceWei)));

interface CurveChartProps {
  points: readonly CurvePoint[];
  /** Share of the curve already sold, 0 to 1. */
  progress: number;
  label: string;
}

/** Price curve with the sold part highlighted. Data is also given as text for screen readers. */
export function CurveChart({ points, progress, label }: CurveChartProps) {
  if (points.length < 2) return null;

  const maxSupply = points[points.length - 1].supply;
  const maxPrice = Math.max(...points.map(priceOf)) || 1;
  const x = (supply: number) => PAD + (supply / maxSupply) * (WIDTH - PAD * 2);
  const y = (price: number) => HEIGHT - PAD - (price / maxPrice) * (HEIGHT - PAD * 2);
  const line = points.map((point, index) => `${index ? "L" : "M"}${x(point.supply).toFixed(1)},${y(priceOf(point)).toFixed(1)}`).join(" ");
  const soldX = x(maxSupply * progress);
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <figure className={styles.figure}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={styles.chart} role="img" aria-label={label}>
        <defs>
          <clipPath id="curve-sold">
            <rect x="0" y="0" width={soldX} height={HEIGHT} />
          </clipPath>
        </defs>
        <path d={`${line} L${x(maxSupply)},${HEIGHT - PAD} L${PAD},${HEIGHT - PAD} Z`} className={styles.area} clipPath="url(#curve-sold)" />
        <path d={line} className={styles.line} />
        <line x1={soldX} x2={soldX} y1={PAD} y2={HEIGHT - PAD} className={styles.marker} />
      </svg>
      <figcaption className={styles.caption}>
        <span>
          {formatNumber(first.supply)} to {formatNumber(last.supply)} supply, {formatNative(first.priceWei)} to {formatNative(last.priceWei)}
        </span>
        <span>{formatPercent(progress, 0)} sold</span>
      </figcaption>
    </figure>
  );
}
