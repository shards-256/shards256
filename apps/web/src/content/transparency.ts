import type { ProtocolConfig } from "@shards256/types";
import type { StatusItem } from "@/lib/content/blocks";

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

function chainLayer({ epochs, epochsPaused }: ProtocolConfig): Omit<StatusItem, "label"> {
  if (epochsPaused) return { state: "PAUSED", tone: "warning", note: "PQEpochVerifier is deployed, but the guardian has paused it" };
  if (epochs.accepted === 0) return { state: "DEPLOYED", tone: "warning", note: "PQEpochVerifier is deployed. No epoch has been verified yet" };
  return { state: "PQ ACTIVE", tone: "success", note: `${plural(epochs.accepted, "epoch")} verified onchain with ML-DSA-44 and ECDSA` };
}

const bitcoinLayer = ({ bitcoin }: ProtocolConfig): Omit<StatusItem, "label"> =>
  bitcoin.anchoredEpochs === 0
    ? { state: "NO ANCHOR YET", tone: "muted", note: "No epoch root has been confirmed on Bitcoin yet" }
    : {
        state: "ANCHORED",
        tone: "warning",
        note: `${plural(bitcoin.anchoredEpochs, "epoch root")} confirmed. Bitcoin itself has no post-quantum signatures`,
      };

/** Layers whose status is a fact about the design, not something to measure. */
const fixedLayers: readonly StatusItem[] = [
  {
    label: "Transport",
    state: "BROWSER-DEPENDENT",
    tone: "muted",
    note: "Hybrid X25519MLKEM768 where the browser and the host support it. Job data is sealed with ML-KEM-768 either way",
  },
  {
    label: "TEE vendors",
    state: "CLASSICAL",
    tone: "muted",
    note: "Vendor attestation roots are classical. A receipt carries the report's digest under the node's ML-DSA signature",
  },
];

export const readinessLayers = (config: ProtocolConfig): readonly StatusItem[] => [
  { label: "Robinhood Chain", ...chainLayer(config) },
  { label: "Bitcoin", ...bitcoinLayer(config) },
  ...fixedLayers,
];

/** Shown instead of values that could not be read. */
export const liveStatusCopy = {
  loading: "Reading the contracts",
  notDeployed: "The contracts are not deployed on this network yet, so there is no status to show.",
  unavailable: "The contracts could not be read right now. Please try again in a moment.",
} as const;

export const revenueRoles = { operator: "operator", holders: "rune holders", treasury: "treasury" } as const;

export const readinessPledge =
  "We call it post-quantum secured compute, not quantum-proof. Runes still move with your wallet's Schnorr/ECDSA keys.";
