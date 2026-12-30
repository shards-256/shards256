"use client";

import { useCallback } from "react";
import { useRunCommand, useTerminalOptional } from "@/components/terminal/TerminalProvider";
import { infoSections } from "@/content/sections";

/**
 * Opens a home-page section where the visitor can see it: on the monitor while it is on,
 * or as the full section below while it is off. Returns false when outside the terminal layout or unknown.
 */
export function useOpenSection(): (anchor: string) => boolean {
  const terminal = useTerminalOptional();
  const runCommand = useRunCommand();

  return useCallback(
    (anchor: string) => {
      if (!terminal) return false;
      const section = infoSections.find((candidate) => candidate.anchor === anchor);
      if (!section) return false;
      const [mainCommand] = section.commands;
      if (terminal.phase !== "off" && mainCommand) runCommand(mainCommand);
      else terminal.showSection(section.anchor);
      return true;
    },
    [terminal, runCommand],
  );
}
