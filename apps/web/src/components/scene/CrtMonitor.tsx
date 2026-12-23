import { siteConfig } from "@/config/site";
import { TerminalScreen } from "@/components/terminal/TerminalScreen";
import { DriveSlot } from "./DriveSlot";
import { PowerButton } from "./PowerButton";
import styles from "./CrtMonitor.module.css";

const VENT_COUNT = 6;

/** A beige-era CRT drawn entirely in CSS, hosting the SHARDS256 terminal. */
export function CrtMonitor() {
  return (
    <div className={styles.monitor}>
      <div className={styles.side} aria-hidden="true" />
      <div className={styles.case}>
        <div className={styles.bezel}>
          <div className={styles.screen}>
            <div className={styles.content}>
              <TerminalScreen />
            </div>
          </div>
        </div>

        <div className={styles.panel}>
          <span className={styles.label}>{siteConfig.device.label}</span>
          <span className={styles.vents} aria-hidden="true">
            {Array.from({ length: VENT_COUNT }, (_, index) => (
              <span key={index} />
            ))}
          </span>
          <DriveSlot />
          <PowerButton />
        </div>
      </div>
    </div>
  );
}
