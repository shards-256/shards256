import { disks } from "@/content/scene";
import { FloppyDisk } from "./FloppyDisk";
import styles from "./DiskStack.module.css";

/** The pile of disks on the desk; each one is a shortcut to a terminal command. */
export function DiskStack() {
  return (
    <ul className={styles.stack} aria-label="Disks">
      {disks.map((disk, index) => (
        <li key={disk.command} className={styles.item} style={{ zIndex: disks.length - index }}>
          <FloppyDisk disk={disk} className={styles.disk} />
        </li>
      ))}
    </ul>
  );
}
