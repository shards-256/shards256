"use client";

import { SECTION_IDS } from "@/config/ui";
import { stickyNotes } from "@/content/scene";
import { useTerminal } from "@/components/terminal/TerminalProvider";
import { CrtMonitor } from "./CrtMonitor";
import { DiskStack } from "./DiskStack";
import { StickyNote } from "./StickyNote";
import styles from "./Workbench.module.css";

/** The desk scene: disks on the left, the monitor in the middle, notes around it. */
export function Workbench() {
  const { phase } = useTerminal();
  const lightsOn = phase === "ready";

  return (
    <section id={SECTION_IDS.workbench} className={styles.workbench} data-lights={lightsOn} aria-label="SHARDS256 terminal">
      <div className={styles.stage}>
        <div className={styles.disks}>
          <DiskStack />
        </div>

        <div className={styles.monitorArea}>
          {lightsOn && (
            <div className={styles.notes}>
              {stickyNotes.map((note) => (
                <StickyNote key={note.text} note={note} />
              ))}
            </div>
          )}
          <CrtMonitor />
        </div>
      </div>
    </section>
  );
}
