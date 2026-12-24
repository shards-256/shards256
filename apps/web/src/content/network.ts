import type { JobTemplateId } from "@shards256/types";
import type { LabeledValue } from "@/lib/content/blocks";
import { appPages } from "./apps";

interface PoolTemplate extends LabeledValue {
  label: JobTemplateId;
}

export const poolTemplates: readonly [PoolTemplate, ...PoolTemplate[]] = [
  { label: "robot-sim", value: "Robot simulation at scale" },
  { label: "synthetic-data", value: "Synthetic data generation" },
  { label: "vla-finetune", value: "Fine-tuning vision-language-action models" },
  { label: "general-inference", value: "General inference for any model" },
];

export const poolMechanics: readonly string[] = [
  "createPool() requests a pool. Its bonding curve opens once the Rune is etched on Bitcoin and its reserve is attested.",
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

export const revenueNote =
  "Split when a job's payment is released, after its epoch has passed PQEpochVerifier and the dispute window is over.";

export const slashingConditions: readonly string[] = [
  "Node misses the deadline of a job that it could have run",
  "TEE attestation fails",
  "Receipt carries an invalid ML-DSA signature or an unregistered key",
  "A fake result is proven through dispute",
];

export const sdkExample = `// AES-256-GCM in 1 MiB chunks, key wrapped with ML-KEM-768 + X25519
const manifest = await sealPayload({ source: dataset, recipientPublicKey: node.mlkemPublicKey, binding, write });

// ML-DSA + ECDSA signature, Merkle epoch proof, Bitcoin anchor, read from your own RPC and explorer
const report = await verifyReceipt(receipt, { chainId, jobMarket, bitcoinConfirmations, sources });`;
