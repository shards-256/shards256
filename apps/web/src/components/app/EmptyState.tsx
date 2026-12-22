import { StateIllustration, type IllustrationName } from "@/components/illustrations/StateIllustration";
import styles from "./EmptyState.module.css";

export interface StateMessage {
  title: string;
  body: string;
}

interface EmptyStateProps extends StateMessage {
  illustration: IllustrationName;
  action?: React.ReactNode;
  /** Announce the message to screen readers when it replaces content (errors). */
  live?: boolean;
}

/** One layout for every empty, waiting and error state: a drawing, a plain title, one sentence, an optional next step. */
export function EmptyState({ title, body, illustration, action, live = false }: EmptyStateProps) {
  return (
    <div className={styles.empty} role={live ? "alert" : undefined}>
      <StateIllustration name={illustration} />
      <div className={styles.text}>
        <p className={styles.title}>{title}</p>
        <p className={styles.body}>{body}</p>
        {action && <div className={styles.action}>{action}</div>}
      </div>
    </div>
  );
}
