import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";
import styles from "./PillButton.module.css";

interface PillLinkProps {
  href: string;
  children: React.ReactNode;
  /** Icon shown in a key-cap chip after the label. */
  keyIcon?: IconName;
  className?: string;
}

/** A navigation link drawn as the header's pill button. */
export function PillLink({ href, children, keyIcon, className }: PillLinkProps) {
  return (
    <Link href={href} className={cn(styles.button, styles.pill, className)}>
      {children}
      {keyIcon && (
        <span className={styles.key}>
          <Icon name={keyIcon} size={14} />
        </span>
      )}
    </Link>
  );
}
