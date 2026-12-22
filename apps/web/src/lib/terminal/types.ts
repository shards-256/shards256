import type { ContentBlock } from "@/lib/content/blocks";
import type { CommandId } from "./command-ids";

export type CommandGroupId = "protocol" | "network" | "transparency" | "system";

export type SystemAction = "clear" | "reboot";

export type CommandEffect =
  | { type: "output"; blocks: readonly ContentBlock[] }
  | { type: "action"; action: SystemAction }
  | { type: "help" };

export interface TerminalCommand {
  id: CommandId;
  group: CommandGroupId;
  summary: string;
  aliases?: readonly string[];
  effect: CommandEffect;
}

export type TerminalEntryContent =
  | { kind: "input"; value: string }
  | { kind: "output"; blocks: readonly ContentBlock[]; command?: CommandId };

export type TerminalEntry = TerminalEntryContent & { id: number };
