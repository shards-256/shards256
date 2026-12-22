"use client";

import type { DragEvent } from "react";
import { DISK_DRAG_MIME } from "@/config/ui";
import type { DiskDefinition } from "@/content/scene";
import { useRunCommand } from "@/components/terminal/TerminalProvider";
import { cn } from "@/lib/cn";
import styles from "./FloppyDisk.module.css";

interface FloppyDiskProps {
  disk: DiskDefinition;
  className?: string;
  style?: React.CSSProperties;
}

/** A 3.5" disk that runs its command when clicked or dropped into the drive. */
export function FloppyDisk({ disk, className, style }: FloppyDiskProps) {
  const runCommand = useRunCommand();

  const onDragStart = (event: DragEvent<HTMLButtonElement>) => {
    event.dataTransfer.setData(DISK_DRAG_MIME, disk.command);
    event.dataTransfer.effectAllowed = "copy";
  };

  return (
    <button
      type="button"
      draggable
      onDragStart={onDragStart}
      onClick={() => runCommand(disk.command)}
      className={cn(styles.disk, styles[disk.tone], className)}
      style={style}
      aria-label={`${disk.title} disk: drag it to the drive or click to load '${disk.command}'`}
    >
      <span className={styles.shutter} aria-hidden="true">
        <span className={styles.window} />
      </span>
      <span className={styles.density} aria-hidden="true">
        HD
      </span>
      <span className={styles.label}>
        <span className={styles.caption}>{disk.caption}</span>
        <span className={styles.title}>{disk.title}</span>
      </span>
    </button>
  );
}
