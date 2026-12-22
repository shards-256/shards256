"use client";

import { useEffect, useState, type DragEvent } from "react";
import { DISK_DRAG_MIME, MOTION } from "@/config/ui";
import { useTerminal } from "@/components/terminal/TerminalProvider";
import { findCommand } from "@/lib/terminal/registry";
import styles from "./DriveSlot.module.css";

const carriesDisk = (event: DragEvent) => event.dataTransfer.types.includes(DISK_DRAG_MIME);

/** The floppy drive: drop a disk here to run its command. */
export function DriveSlot() {
  const { run } = useTerminal();
  const [isOver, setIsOver] = useState(false);
  const [isReading, setIsReading] = useState(false);

  useEffect(() => {
    if (!isReading) return;
    const timer = window.setTimeout(() => setIsReading(false), MOTION.diskInsertMs);
    return () => window.clearTimeout(timer);
  }, [isReading]);

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!carriesDisk(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsOver(true);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsOver(false);
    const command = findCommand(event.dataTransfer.getData(DISK_DRAG_MIME));
    if (!command) return;
    setIsReading(true);
    run(command.id);
  };

  return (
    <div
      className={styles.drive}
      data-over={isOver}
      data-reading={isReading}
      onDragOver={onDragOver}
      onDragLeave={() => setIsOver(false)}
      onDrop={onDrop}
      aria-label="Floppy drive"
      role="group"
    >
      <span className={styles.slit} />
      <span className={styles.activity} aria-hidden="true" />
    </div>
  );
}
