import type { StatusItem } from "@/lib/content/blocks";

export const readinessLayers: readonly StatusItem[] = [
  {
    label: "Robinhood Chain",
    state: "PQ ACTIVE",
    tone: "success",
    note: "ML-DSA receipts, per-epoch verification, hybrid PQ smart accounts",
  },
  {
    label: "Transport",
    state: "PQ ACTIVE",
    tone: "success",
    note: "TLS 1.3 with hybrid X25519MLKEM768 key exchange",
  },
  {
    label: "Bitcoin",
    state: "PQ-READY",
    tone: "warning",
    note: "SHA-256 anchoring today, treasury moves to P2MR when BIP-360 activates",
  },
  {
    label: "TEE vendors",
    state: "CLASSICAL",
    tone: "muted",
    note: "Vendor attestation roots are classical; each report is wrapped with the node's ML-DSA signature",
  },
];

export const readinessPledge =
  "We call it post-quantum secured compute, not quantum-proof. Runes still move with your wallet's Schnorr/ECDSA keys.";
