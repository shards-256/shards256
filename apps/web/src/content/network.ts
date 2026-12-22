import type { LabeledValue } from "@/lib/content/blocks";
import { appPages } from "./apps";

export const poolTemplates: readonly LabeledValue[] = [
  { label: "robot-sim", value: "Robot simulation at scale" },
  { label: "synthetic", value: "Synthetic data generation" },
  { label: "vla-tune", value: "Fine-tuning vision-language-action models" },
  { label: "inference", value: "General inference for any model" },
];

export const poolMechanics: readonly string[] = [
  "createPool() etches a Rune on Bitcoin and opens a bonding curve.",
  "Only operators with a verified post-quantum identity can create pools.",
  "Rune holders receive a share of the revenue the pool earns.",
];

export const pqSecuredBadge =
  "PQ-Secured Pool: the operator runs a TEE with ML-DSA and ML-KEM keys active.";

/** One line per app module, for the terminal's `app` command. */
export const appSurfaces: readonly LabeledValue[] = appPages.map((page) => ({
  label: page.navLabel.toLowerCase(),
  value: page.summary,
}));

export const revenueSplit: readonly LabeledValue[] = [
  { label: "operator", value: "70%", tone: "accent" },
  { label: "rune holders", value: "20%" },
  { label: "treasury", value: "10%" },
];

export const revenueNote =
  "Distributed every epoch, once the epoch root passes PQEpochVerifier.";

export const slashingConditions: readonly string[] = [
  "Node goes offline or misses a deadline",
  "TEE attestation fails",
  "Receipt carries an invalid ML-DSA signature or an unregistered key",
  "A fake result is proven through dispute",
];

export const sdkExample = `// AES-256-GCM payload, key wrapped with ML-KEM-768 + X25519
const sealed = await encryptForNode(dataset, node.mlkemPublicKey);

// ML-DSA + ECDSA signature, Merkle epoch proof, Bitcoin anchor
const report = await verifyReceipt(receipt);`;
