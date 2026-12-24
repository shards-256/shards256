"use client";

import { useCallback } from "react";
import { useRunCommand, useTerminal } from "@/components/terminal/TerminalProvider";
import { infoSections } from "@/content/sections";

/**
 * Opens a home-page section where the visitor can see it: on the monitor while it is on,
 * or as the full section below while it is off. Returns false when the anchor is unknown.
 */
export function useOpenSection(): (anchor: string) => boolean {
  const { phase, showSection } = useTerminal();
  const runCommand = useRunCommand();
  const isMonitorOn = phase !== "off";

  return useCallback(
    (anchor: string) => {
      const section = infoSections.find((candidate) => candidate.anchor === anchor);
      if (!section) return false;
      const [mainCommand] = section.commands;
      if (isMonitorOn && mainCommand) runCommand(mainCommand);
      else showSection(section.anchor);
      return true;
    },
    [isMonitorOn, runCommand, showSection],
  );
}
