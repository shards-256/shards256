import styles from "./Stats.module.css";

export interface Stat {
  label: string;
  value: string;
}

/** Row of key figures. Values use tabular numbers so they line up. */
export function Stats({ items }: { items: readonly Stat[] }) {
  return (
    <dl className={styles.stats}>
      {items.map((item) => (
        <div key={item.label} className={styles.stat}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
