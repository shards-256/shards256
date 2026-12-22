import { SquaresTerminal } from "./SquaresTerminal";
import styles from "./SiteBackdrop.module.css";

/** The faint squares field behind every page. */
export function SiteBackdrop() {
  return (
    <div className={styles.backdrop} aria-hidden="true">
      <SquaresTerminal />
    </div>
  );
}
