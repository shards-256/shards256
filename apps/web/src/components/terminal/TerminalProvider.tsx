"use client";

import { createContext, useCallback, useContext, useMemo, useReducer, type ReactNode } from "react";
import { SECTION_IDS } from "@/config/ui";
import { scrollToId } from "@/lib/dom";
import {
  initialTerminalState,
  terminalReducer,
  type TerminalPhase,
} from "@/lib/terminal/engine";
import type { TerminalEntry } from "@/lib/terminal/types";

interface TerminalContextValue {
  phase: TerminalPhase;
  entries: readonly TerminalEntry[];
  history: readonly string[];
  boot: () => void;
  completeBoot: () => void;
  run: (input: string) => void;
  togglePower: () => void;
}

const TerminalContext = createContext<TerminalContextValue | null>(null);

export function TerminalProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(terminalReducer, initialTerminalState);

  const boot = useCallback(() => dispatch({ type: "boot" }), []);
  const completeBoot = useCallback(() => dispatch({ type: "bootComplete" }), []);
  const run = useCallback((input: string) => dispatch({ type: "run", input }), []);
  const togglePower = useCallback(() => dispatch({ type: "togglePower" }), []);

  const value = useMemo<TerminalContextValue>(
    () => ({
      phase: state.phase,
      entries: state.entries,
      history: state.history,
      boot,
      completeBoot,
      run,
      togglePower,
    }),
    [state.phase, state.entries, state.history, boot, completeBoot, run, togglePower],
  );

  return <TerminalContext.Provider value={value}>{children}</TerminalContext.Provider>;
}

export const useTerminal = (): TerminalContextValue => {
  const context = useContext(TerminalContext);
  if (!context) throw new Error("useTerminal must be used inside <TerminalProvider>");
  return context;
};

/** Runs a command and brings the monitor into view, for triggers that live outside it. */
export const useRunCommand = (): ((input: string) => void) => {
  const { run } = useTerminal();
  return useCallback(
    (input: string) => {
      run(input);
      scrollToId(SECTION_IDS.workbench, "center");
    },
    [run],
  );
};
