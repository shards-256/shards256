import { dataStateCopy } from "@/content/apps";
import { EmptyState, type StateMessage } from "./EmptyState";
import { RetryButton } from "./RetryButton";
import styles from "./DataState.module.css";

type Status = "loading" | "unavailable" | "not_found";

interface DataStateProps {
  status: Status;
  /** Copy for a record that does not exist, when the default does not fit. */
  notFound?: StateMessage;
}

/** The three non-data outcomes of an API read, shown the same way on every page. */
export function DataState({ status, notFound = dataStateCopy.notFound }: DataStateProps) {
  if (status === "loading") {
    return (
      <div className={styles.loading} role="status">
        <span className="sr-only">{dataStateCopy.loading}</span>
        <span className={styles.bar} />
        <span className={styles.bar} />
        <span className={styles.bar} />
      </div>
    );
  }
  if (status === "not_found") return <EmptyState illustration="search" {...notFound} />;
  return <EmptyState illustration="offline" live {...dataStateCopy.unavailable} action={<RetryButton label={dataStateCopy.retry} />} />;
}
