import { cn } from "@/lib/cn";
import styles from "./IndexLabel.module.css";

interface IndexLabelProps {
  index: number;
  total?: number;
  label: string;
  className?: string;
}

const pad = (value: number): string => String(value).padStart(2, "0");

/** Section marker in the form "[ 01 / 08 ] label". */
export function IndexLabel({ index, total, label, className }: IndexLabelProps) {
  return (
    <p className={cn(styles.label, className)}>
      <span className={styles.bracket} aria-hidden="true">[</span>
      <span className={styles.index}>{pad(index)}</span>
      {total !== undefined && <span className={styles.total}>/ {pad(total)}</span>}
      <span className={styles.bracket} aria-hidden="true">]</span>
      <span className={styles.dot} aria-hidden="true" />
      <span>{label}</span>
    </p>
  );
}
