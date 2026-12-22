import { cn } from "@/lib/cn";
import styles from "./SectionHeading.module.css";

interface SectionHeadingProps {
  eyebrow: string;
  title: string;
  lede?: string;
  as?: "h1" | "h2";
  size?: "display" | "standard";
  headingId?: string;
  className?: string;
}

export function SectionHeading({ eyebrow, title, lede, as: Heading = "h2", size = "standard", headingId, className }: SectionHeadingProps) {
  return (
    <div className={cn(styles.heading, className)}>
      <p className={styles.eyebrow}>{eyebrow}</p>
      <Heading id={headingId} className={cn(styles.headline, styles[size])}>{title}</Heading>
      {lede && <p className={styles.lede}>{lede}</p>}
    </div>
  );
}
