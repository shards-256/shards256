import { siteConfig } from "@/config/site";
import { attractScreen, type AttractChart } from "@/content/scene";
import styles from "./AttractScreen.module.css";

const CHART_WIDTH = 100;
const CHART_HEIGHT = 48;

/** Rounds SVG coordinates so server and client serialize identical attributes. */
const round = (value: number): number => Math.round(value * 100) / 100;

/** Decorative decaying bars, the same on every render. They do not stand for data. */
const barHeights = (count: number): number[] =>
  Array.from({ length: count }, (_, index) => 0.12 + 0.88 * Math.exp(-index / (count / 3.2)));

function BarChart({ label, barCount }: AttractChart) {
  const heights = barHeights(barCount);
  const slot = CHART_WIDTH / barCount;
  const curve = heights
    .map((_, index) => {
      const x = index * slot + slot / 2;
      const y = CHART_HEIGHT - CHART_HEIGHT * (1 - Math.exp(-index / (barCount / 4))) * 0.92;
      return `${index === 0 ? "M" : "L"}${round(x)},${round(y)}`;
    })
    .join(" ");

  return (
    <figure className={styles.chart}>
      <figcaption className={styles.chartLabel}>{label}</figcaption>
      <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        {heights.map((height, index) => (
          <rect
            key={index}
            className={index === 0 ? styles.barPeak : styles.bar}
            x={round(index * slot + slot * 0.15)}
            y={round(CHART_HEIGHT - height * CHART_HEIGHT)}
            width={round(slot * 0.7)}
            height={round(height * CHART_HEIGHT)}
          />
        ))}
        <path className={styles.curve} d={curve} />
      </svg>
    </figure>
  );
}

/** The idle screen shown before the node boots. */
export function AttractScreen() {
  return (
    <div className={styles.screen}>
      <div className={styles.charts}>
        {attractScreen.charts.map((chart) => (
          <BarChart key={chart.label} {...chart} />
        ))}
      </div>

      <div className={styles.logoWrap}>
        <svg className={styles.orbit} viewBox="0 0 200 80" aria-hidden="true">
          <ellipse cx="100" cy="40" rx="96" ry="34" />
          <ellipse cx="100" cy="40" rx="60" ry="34" />
          <ellipse cx="100" cy="40" rx="22" ry="34" />
          <line x1="4" y1="40" x2="196" y2="40" />
        </svg>
        <p className={styles.logo}>{siteConfig.name}</p>
      </div>

      <p className={styles.cta}>
        {attractScreen.callToAction}
        <span className={styles.cursor} aria-hidden="true" />
      </p>

      <ul className={styles.footer}>
        {attractScreen.footer.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
