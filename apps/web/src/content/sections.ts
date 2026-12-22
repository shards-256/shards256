import { ROUTES } from "@/config/routes";
import type { AsciiSceneName } from "@/lib/ascii/scenes";
import { COMMAND, type CommandId } from "@/lib/terminal/command-ids";

export interface InfoSectionDefinition {
  /** Anchor on the home page. */
  anchor: string;
  /** Short label used by the section navigation. */
  navLabel: string;
  eyebrow: string;
  title: string;
  lede: string;
  /** Terminal commands whose output fills the section, in order. */
  commands: readonly CommandId[];
  /** ASCII illustration beside the section, with the caption under it. */
  figure: { scene: AsciiSceneName; caption: string };
}

export const sectionsIntro = {
  eyebrow: "Keep scrolling",
  title: "Everything the terminal knows, laid out in full.",
  lede: "Prefer reading to typing? Every command on the monitor has a section here. Pick one, or scroll straight through.",
  figure: { scene: "globe", caption: "One network, every pool, sealed end to end" },
} as const;

export const infoSections: readonly InfoSectionDefinition[] = [
  {
    anchor: "protocol",
    navLabel: "Protocol",
    eyebrow: "01 / about",
    title: "GPU compute for robots, sealed for the quantum era.",
    lede: "A DePIN network where every pool is a Bitcoin Rune and every job is encrypted, signed and recorded with post-quantum cryptography.",
    commands: [COMMAND.about, COMMAND.why256],
    figure: { scene: "lattice", caption: "Lattice maths behind ML-KEM and ML-DSA" },
  },
  {
    anchor: "crypto-stack",
    navLabel: "Crypto stack",
    eyebrow: "02 / stack",
    title: "Hybrid by default, post-quantum at the core.",
    lede: "NIST-standardised algorithms run alongside classical ones, so security holds as long as either side does.",
    commands: [COMMAND.stack],
    figure: { scene: "interference", caption: "Classical and post-quantum, running together" },
  },
  {
    anchor: "job-flow",
    navLabel: "Job flow",
    eyebrow: "03 / flow",
    title: "One job, end to end.",
    lede: "From pool selection to Bitcoin anchor, the data never leaves the enclave unencrypted.",
    commands: [COMMAND.flow],
    figure: { scene: "enclave", caption: "Data enters the enclave sealed" },
  },
  {
    anchor: "architecture",
    navLabel: "Architecture",
    eyebrow: "04 / arch",
    title: "Three layers, one chain of trust.",
    lede: "Bitcoin for issuance and public anchoring, Robinhood Chain for markets and verification, off-chain nodes for compute.",
    commands: [COMMAND.arch],
    figure: { scene: "layers", caption: "Bitcoin, Robinhood Chain, compute nodes" },
  },
  {
    anchor: "pools",
    navLabel: "Pools",
    eyebrow: "05 / pools",
    title: "Every GPU pool is a Rune.",
    lede: "Pools launch on a bonding curve, and holders share in the revenue of the jobs the pool runs.",
    commands: [COMMAND.pools, COMMAND.revenue],
    figure: { scene: "chip", caption: "Each core busy with a paid job" },
  },
  {
    anchor: "operators",
    navLabel: "Operators",
    eyebrow: "06 / slashing",
    title: "Operators earn by proving their work.",
    lede: "Identity, attestation and receipts are all signed with ML-DSA. Anything that does not verify is slashed.",
    commands: [COMMAND.slashing],
    figure: { scene: "ripple", caption: "Every receipt signed and checked" },
  },
  {
    anchor: "sdk",
    navLabel: "SDK",
    eyebrow: "07 / sdk",
    title: "Two calls to private compute.",
    lede: "The TypeScript and Python SDKs encrypt on the client and verify every receipt you get back.",
    commands: [COMMAND.sdk],
    figure: { scene: "helix", caption: "Encrypt, then verify" },
  },
  {
    anchor: "readiness",
    navLabel: "Readiness",
    eyebrow: "08 / readiness",
    title: "Quantum readiness, layer by layer.",
    lede: "Transparency is the product. Here is exactly what is post-quantum today and what is waiting on upstream.",
    commands: [COMMAND.readiness],
    figure: { scene: "meters", caption: "How far each layer has moved to post-quantum" },
  },
];

/** The home section that covers a command, if any. */
export const sectionForCommand = (command: CommandId): InfoSectionDefinition | undefined =>
  infoSections.find((section) => section.commands.includes(command));

/** Commands whose full story lives on its own page rather than a home section. */
export const pageForCommand: Partial<Record<CommandId, { label: string; href: string }>> = {
  [COMMAND.app]: { label: "apps page", href: ROUTES.apps },
};
