"use client";

import type { CommandId } from "@/lib/terminal/command-ids";
import { useRunCommand } from "@/components/terminal/TerminalProvider";
import { cn } from "@/lib/cn";
import styles from "./CommandLink.module.css";

interface CommandLinkProps {
  command: CommandId;
  children: React.ReactNode;
  variant?: "inline" | "underline";
  className?: string;
}

/** Text that reads like a link and runs a terminal command. */
export function CommandLink({ command, children, variant = "inline", className }: CommandLinkProps) {
  const runCommand = useRunCommand();
  return (
    <button
      type="button"
      className={cn(styles.link, styles[variant], className)}
      onClick={() => runCommand(command)}
      title={`Run '${command}' in the terminal`}
    >
      {children}
    </button>
  );
}
