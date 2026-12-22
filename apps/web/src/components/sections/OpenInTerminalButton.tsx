"use client";

import type { CommandId } from "@/lib/terminal/command-ids";
import { useRunCommand } from "@/components/terminal/TerminalProvider";
import { TerminalGlyph } from "@/components/ui/TerminalGlyph";
import styles from "./OpenInTerminalButton.module.css";

/** Sends the visitor back up to the monitor with this section's command running. */
export function OpenInTerminalButton({ command }: { command: CommandId }) {
  const runCommand = useRunCommand();
  return (
    <button type="button" className={styles.button} onClick={() => runCommand(command)}>
      <TerminalGlyph />
      <span>
        run <code>{command}</code> on the monitor
      </span>
    </button>
  );
}
