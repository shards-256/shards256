import { socialLinks } from "@/config/site";
import { commandGroupLabels } from "@/content/scene";
import {
  aboutFacts,
  aboutSummary,
  aboutThesis,
  architectureLayers,
  cryptoStackColumns,
  cryptoStackRows,
  epochRationale,
  hybridPrinciple,
  jobFlowSteps,
  meaningOf256,
} from "@/content/protocol";
import {
  appSurfaces,
  poolMechanics,
  poolTemplates,
  pqSecuredBadge,
  revenueNote,
  revenueSplit,
  sdkExample,
  slashingConditions,
} from "@/content/network";
import { readinessLayers, readinessPledge } from "@/content/transparency";
import { COMMAND, type CommandId } from "./command-ids";
import type { ContentBlock } from "@/lib/content/blocks";
import type { CommandGroupId, TerminalCommand } from "./types";

const GROUP_ORDER: readonly CommandGroupId[] = ["protocol", "network", "transparency", "system"];

const contactBlocks = (): readonly ContentBlock[] =>
  socialLinks.length > 0
    ? [
        { kind: "heading", text: "Reach the core team" },
        { kind: "pairs", rows: socialLinks.map(({ label, href }) => ({ label, value: href.replace(/^mailto:/, "") })) },
      ]
    : [{ kind: "text", text: "Official channels are announced on the SHARD256 launch page.", tone: "muted" }];

const commandList: readonly TerminalCommand[] = [
  {
    id: COMMAND.about,
    group: "protocol",
    summary: "what SHARD256 is",
    aliases: ["whoami"],
    effect: {
      type: "output",
      blocks: [
        { kind: "text", text: aboutSummary },
        { kind: "pairs", rows: aboutFacts },
        { kind: "text", text: aboutThesis, tone: "muted" },
      ],
    },
  },
  {
    id: COMMAND.why256,
    group: "protocol",
    summary: "the meaning of 256",
    effect: { type: "output", blocks: [{ kind: "pairs", rows: meaningOf256 }] },
  },
  {
    id: COMMAND.stack,
    group: "protocol",
    summary: "post-quantum crypto stack",
    aliases: ["crypto", "pq"],
    effect: {
      type: "output",
      blocks: [
        { kind: "table", columns: cryptoStackColumns, rows: cryptoStackRows },
        { kind: "text", text: hybridPrinciple, tone: "accent" },
      ],
    },
  },
  {
    id: COMMAND.flow,
    group: "protocol",
    summary: "trace one job end to end",
    aliases: ["job"],
    effect: {
      type: "output",
      blocks: [
        { kind: "heading", text: "Post-quantum job flow" },
        { kind: "steps", items: jobFlowSteps },
        { kind: "text", text: epochRationale, tone: "muted" },
      ],
    },
  },
  {
    id: COMMAND.arch,
    group: "protocol",
    summary: "three-layer architecture",
    aliases: ["architecture"],
    effect: {
      type: "output",
      blocks: architectureLayers.flatMap<ContentBlock>((layer) => [
        { kind: "heading", text: layer.name },
        { kind: "list", items: layer.components },
      ]),
    },
  },
  {
    id: COMMAND.pools,
    group: "network",
    summary: "GPU pools, runes and curves",
    effect: {
      type: "output",
      blocks: [
        { kind: "list", items: poolMechanics },
        { kind: "heading", text: "Job templates" },
        { kind: "pairs", rows: poolTemplates },
        { kind: "text", text: pqSecuredBadge, tone: "success" },
      ],
    },
  },
  {
    id: COMMAND.app,
    group: "network",
    summary: "what the web app does",
    effect: { type: "output", blocks: [{ kind: "pairs", rows: appSurfaces }] },
  },
  {
    id: COMMAND.revenue,
    group: "network",
    summary: "how revenue is split",
    effect: {
      type: "output",
      blocks: [
        { kind: "pairs", rows: revenueSplit },
        { kind: "text", text: revenueNote, tone: "muted" },
      ],
    },
  },
  {
    id: COMMAND.slashing,
    group: "network",
    summary: "when operators get slashed",
    effect: { type: "output", blocks: [{ kind: "list", items: slashingConditions }] },
  },
  {
    id: COMMAND.sdk,
    group: "network",
    summary: "client SDK in two calls",
    effect: { type: "output", blocks: [{ kind: "code", code: sdkExample }] },
  },
  {
    id: COMMAND.readiness,
    group: "transparency",
    summary: "quantum readiness per layer",
    aliases: ["quantum"],
    effect: {
      type: "output",
      blocks: [
        { kind: "status", items: readinessLayers },
        { kind: "text", text: readinessPledge, tone: "muted" },
      ],
    },
  },
  {
    id: COMMAND.contact,
    group: "system",
    summary: "official channels",
    effect: { type: "output", blocks: contactBlocks() },
  },
  { id: COMMAND.clear, group: "system", summary: "clear the screen", aliases: ["cls"], effect: { type: "action", action: "clear" } },
  { id: COMMAND.reboot, group: "system", summary: "restart the node", effect: { type: "action", action: "reboot" } },
];

export const terminalCommands: readonly TerminalCommand[] = [
  ...commandList,
  { id: COMMAND.help, group: "system", summary: "list every command", aliases: ["?"], effect: { type: "help" } },
];

const lookup = new Map<string, TerminalCommand>(
  terminalCommands.flatMap((command) => [command.id, ...(command.aliases ?? [])].map((name) => [name, command] as const)),
);

export const findCommand = (input: string): TerminalCommand | undefined =>
  lookup.get(input.trim().toLowerCase());

export const getCommand = (id: CommandId): TerminalCommand => {
  const command = lookup.get(id);
  if (!command) throw new Error(`Unknown command id: ${id}`);
  return command;
};

/** Completes a partial command name, or returns the input unchanged when it is ambiguous. */
export const completeCommand = (partial: string): string => {
  const prefix = partial.trim().toLowerCase();
  if (!prefix) return partial;
  const matches = terminalCommands.map((c) => c.id).filter((id) => id.startsWith(prefix));
  return matches.length === 1 ? matches[0] : partial;
};

export const commandsByGroup = (): ReadonlyArray<{ group: CommandGroupId; label: string; commands: readonly TerminalCommand[] }> =>
  GROUP_ORDER.map((group) => ({
    group,
    label: commandGroupLabels[group],
    commands: terminalCommands.filter((c) => c.group === group),
  }));

/** Builds the help screen from the registry so it never drifts from the real command list. */
export const helpBlocks = (): readonly ContentBlock[] => [
  { kind: "heading", text: "Available commands" },
  {
    kind: "pairs",
    rows: commandsByGroup().map(({ label, commands }) => ({
      label,
      value: commands.map((command) => command.id).join(", "),
    })),
  },
  { kind: "text", text: "Arrow keys browse history. Tab completes a command.", tone: "muted" },
];

/** The content a command prints, or nothing for system actions. */
export const getCommandBlocks = (id: CommandId): readonly ContentBlock[] => {
  const { effect } = getCommand(id);
  if (effect.type === "output") return effect.blocks;
  if (effect.type === "help") return helpBlocks();
  return [];
};
