import { helpBlocks, findCommand } from "./registry";
import type { ContentBlock } from "@/lib/content/blocks";
import type { TerminalEntry, TerminalEntryContent } from "./types";

export type TerminalPhase = "idle" | "booting" | "ready" | "off";

export interface TerminalState {
  phase: TerminalPhase;
  entries: readonly TerminalEntry[];
  history: readonly string[];
  /** A command requested before the node finished booting; it runs right after boot. */
  pending: string | null;
  nextId: number;
  /** A home-page section to scroll to once the monitor is off and the sections are shown. */
  requestedSection: string | null;
}

export type TerminalAction =
  | { type: "boot" }
  | { type: "bootComplete" }
  | { type: "run"; input: string }
  | { type: "togglePower" }
  | { type: "showSection"; anchor: string }
  | { type: "sectionShown" };

export const initialTerminalState: TerminalState = {
  phase: "idle",
  entries: [],
  history: [],
  pending: null,
  nextId: 0,
  requestedSection: null,
};

const notFound = (input: string): readonly ContentBlock[] => [
  { kind: "text", text: `command not found: ${input}. Type 'help' to see every command.`, tone: "danger" },
];

const append = (state: TerminalState, ...entries: TerminalEntryContent[]): TerminalState => ({
  ...state,
  entries: [...state.entries, ...entries.map((entry, index) => ({ ...entry, id: state.nextId + index }))],
  nextId: state.nextId + entries.length,
});

const execute = (state: TerminalState, rawInput: string): TerminalState => {
  const input = rawInput.trim();
  const withHistory: TerminalState = input ? { ...state, history: [...state.history, input] } : state;
  const echo = { kind: "input" as const, value: input };

  if (!input) return append(withHistory, echo);

  const command = findCommand(input);
  if (!command) return append(withHistory, echo, { kind: "output", blocks: notFound(input) });

  switch (command.effect.type) {
    case "output":
      return append(withHistory, echo, { kind: "output", blocks: command.effect.blocks, command: command.id });
    case "help":
      return append(withHistory, echo, { kind: "output", blocks: helpBlocks() });
    case "action":
      return command.effect.action === "clear"
        ? { ...withHistory, entries: [] }
        : { ...withHistory, phase: "booting", entries: [] };
  }
};

export const terminalReducer = (state: TerminalState, action: TerminalAction): TerminalState => {
  switch (action.type) {
    case "boot":
      return state.phase === "idle" || state.phase === "off" ? { ...state, phase: "booting" } : state;

    case "bootComplete": {
      const ready: TerminalState = { ...state, phase: "ready", pending: null };
      return state.pending ? execute(ready, state.pending) : ready;
    }

    case "run":
      return state.phase === "ready"
        ? execute(state, action.input)
        : { ...state, phase: "booting", pending: action.input };

    case "togglePower":
      return state.phase === "off"
        ? { ...state, phase: "booting" }
        : { ...state, phase: "off", pending: null };

    case "showSection":
      return { ...state, phase: "off", pending: null, requestedSection: action.anchor };

    case "sectionShown":
      return { ...state, requestedSection: null };
  }
};
