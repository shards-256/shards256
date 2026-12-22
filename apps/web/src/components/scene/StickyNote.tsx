"use client";

import type { CSSProperties } from "react";
import type { StickyNoteDefinition } from "@/content/scene";
import { useTerminal } from "@/components/terminal/TerminalProvider";
import { cn } from "@/lib/cn";
import styles from "./StickyNote.module.css";

/** A paper note stuck around the monitor. Notes with a command run it when clicked. */
export function StickyNote({ note }: { note: StickyNoteDefinition }) {
  const { run } = useTerminal();
  const placement = {
    "--note-x": `${note.x}%`,
    "--note-y": `${note.y}%`,
    "--note-rotate": `${note.rotate}deg`,
  } as CSSProperties;
  const className = cn(styles.note, styles[note.tone]);
  const { command } = note;

  return command ? (
    <button type="button" className={className} style={placement} onClick={() => run(command)}>
      {note.text}
    </button>
  ) : (
    <p className={className} style={placement}>
      {note.text}
    </p>
  );
}
