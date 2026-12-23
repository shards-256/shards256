import { COMMAND, type CommandId } from "@/lib/terminal/command-ids";

export type IntroSegment =
  | { type: "brand"; text: string }
  | { type: "text"; text: string }
  | { type: "command"; text: string; command: CommandId };

export const introLead: readonly IntroSegment[] = [
  { type: "brand", text: "SHARDS256" },
  { type: "text", text: ", a post-quantum private DePIN GPU network for physical AI. Every GPU pool launches as a " },
  { type: "command", text: "Rune on Bitcoin", command: COMMAND.pools },
  { type: "text", text: ", settles on " },
  { type: "command", text: "Robinhood Chain", command: COMMAND.arch },
  { type: "text", text: " and seals client data with " },
  { type: "command", text: "ML-KEM-768", command: COMMAND.stack },
  { type: "text", text: ". Receipts are signed with ML-DSA, verified " },
  { type: "command", text: "once per epoch", command: COMMAND.flow },
  { type: "text", text: " and anchored to Bitcoin." },
];

export const introSupport =
  "Robot data outlives today's cryptography. We encrypt, sign and record every job as if the quantum computer already exists.";

export const heroActions = {
  primary: "Open app",
  secondary: "Read the docs",
} as const;
