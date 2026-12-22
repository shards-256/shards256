import { COMMAND, type CommandId } from "@/lib/terminal/command-ids";
import type { Tone } from "@/lib/content/blocks";

export interface BootLine {
  text: string;
  status?: string;
  tone?: Tone;
}

export const bootLines: readonly BootLine[] = [
  { text: "Generating ML-DSA-44 node identity", status: "OK", tone: "success" },
  { text: "Generating ML-KEM-768 encapsulation keys", status: "OK", tone: "success" },
  { text: "Hybrid TLS 1.3 handshake, X25519MLKEM768", status: "OK", tone: "success" },
  { text: "Wrapping TEE attestation with ML-DSA", status: "OK", tone: "success" },
  { text: "Loading PQEpochVerifier", status: "OK", tone: "success" },
  { text: "Syncing epoch Merkle root", status: "anchored", tone: "accent" },
  { text: "Bitcoin layer: SHA-256 anchor via OP_RETURN", status: "PQ-ready", tone: "warning" },
];

export const bootSignOff = "// sealed for the post-quantum era.";

export type DiskTone = "slate" | "amber" | "teal" | "violet" | "rose" | "olive" | "sky";

export interface DiskDefinition {
  command: CommandId;
  title: string;
  caption: string;
  tone: DiskTone;
}

export const disks: readonly DiskDefinition[] = [
  { command: COMMAND.about, title: "whoami", caption: "the network", tone: "slate" },
  { command: COMMAND.stack, title: "PQ Stack", caption: "fips 203-205", tone: "amber" },
  { command: COMMAND.flow, title: "Job Flow", caption: "end to end", tone: "teal" },
  { command: COMMAND.pools, title: "Pools", caption: "runes + curves", tone: "violet" },
  { command: COMMAND.readiness, title: "Readiness", caption: "layer by layer", tone: "olive" },
  { command: COMMAND.sdk, title: "Client SDK", caption: "ts + python", tone: "sky" },
];

export interface StickyNoteDefinition {
  text: string;
  /** Position on the board around the monitor, as percentages of the board. */
  x: number;
  y: number;
  rotate: number;
  tone: "yellow" | "pink" | "lilac";
  command?: CommandId;
}

export const stickyNotes: readonly StickyNoteDefinition[] = [
  { text: "welcome to the shard.", x: -9, y: 4, rotate: -6, tone: "yellow" },
  { text: "tip: drag a disk into the drive", x: 2, y: 101, rotate: 4, tone: "yellow" },
  { text: "every receipt is signed twice", x: 74, y: 102, rotate: -3, tone: "lilac", command: COMMAND.stack },
  { text: "harvest now, decrypt later? not here.", x: 96, y: 6, rotate: 5, tone: "pink", command: COMMAND.about },
  { text: "hybrid always: classic + PQ", x: 98, y: 34, rotate: -4, tone: "yellow", command: COMMAND.stack },
  { text: "256 = SHA-256 + AES-256", x: 95, y: 62, rotate: 3, tone: "yellow", command: COMMAND.why256 },
  { text: "type 'flow' to trace one job", x: 26, y: 102, rotate: -5, tone: "yellow", command: COMMAND.flow },
  { text: "receipts verified once per epoch", x: 50, y: 100, rotate: 4, tone: "pink", command: COMMAND.flow },
];

export interface AttractChart {
  label: string;
  barCount: number;
}

export const attractScreen = {
  charts: [
    { label: "GPU LOAD", barCount: 18 },
    { label: "EPOCH RECEIPTS", barCount: 22 },
  ] satisfies readonly AttractChart[],
  callToAction: "PRESS ANY KEY",
  footer: ["ML-KEM-768", "AWAITING INPUT", "ML-DSA-44"],
} as const;

export const consoleWelcome = {
  hint: "Type 'help', or pick a command below.",
  quickCommands: [COMMAND.help, COMMAND.flow, COMMAND.readiness] satisfies readonly CommandId[],
  tip: "Tip: drag a disk from the desk into the drive.",
} as const;

export const commandGroupLabels = {
  protocol: "protocol",
  network: "network",
  transparency: "transparency",
  system: "system",
} as const;
