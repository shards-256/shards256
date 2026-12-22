import type { LabeledValue } from "@/lib/content/blocks";

export const aboutSummary =
  "SHARD256 is a DePIN GPU network for physical AI workloads (robot simulation, synthetic data, VLA fine-tuning and inference), designed post-quantum from day one.";

export const aboutFacts: readonly LabeledValue[] = [
  { label: "chains", value: "Bitcoin (Runes) + Robinhood Chain" },
  { label: "pools", value: "Each GPU pool is a Rune with a bonding curve" },
  { label: "holders", value: "Earn a share of every job the pool executes" },
  { label: "privacy", value: "Client data sealed with ML-KEM-768 + AES-256-GCM", tone: "accent" },
];

export const aboutThesis =
  "Harvest now, decrypt later: factory video, warehouse maps and robot models keep their value for years. Attackers can record encrypted traffic today and open it once quantum computers arrive. SHARD256 seals it with post-quantum cryptography so it stays private long after.";

export const meaningOf256: readonly LabeledValue[] = [
  { label: "SHA-256", value: "The hash at the core of Bitcoin" },
  { label: "hash-based", value: "SHA-256 / SHA-3 are among the most quantum-resistant primitives" },
  { label: "AES-256", value: "Symmetric encryption that stays strong in the quantum era" },
];

export const cryptoStackColumns = ["function", "classical", "shard256", "standard"] as const;

export const cryptoStackRows: ReadonlyArray<readonly string[]> = [
  ["Node signature / attestation", "ECDSA", "ML-DSA-44 + ECDSA", "FIPS 204"],
  ["Wallet signature (smart account)", "ECDSA", "Falcon-512 / ML-DSA-44", "FN-DSA / FIPS 204"],
  ["Long-term root of trust", "Multisig ECDSA", "SLH-DSA (SPHINCS+)", "FIPS 205"],
  ["Key exchange (job data)", "ECDH / X25519", "ML-KEM-768 + X25519", "FIPS 203"],
  ["Payload encryption", "AES-128", "AES-256-GCM", "-"],
  ["Hash / commitment", "Keccak / SHA-256", "SHA-256 / SHA3-256", "-"],
  ["ZK proof (privacy)", "Groth16", "STARK", "-"],
];

export const hybridPrinciple =
  "Hybrid by default: every signature and key exchange runs classical and post-quantum together. The system stays secure as long as either one holds.";

export const jobFlowSteps: readonly string[] = [
  "Client picks a pool. The SDK fetches the node's ML-KEM-768 key and checks it against the on-chain hash.",
  "Data is encrypted with AES-256-GCM. The AES key is wrapped with ML-KEM-768 + X25519 and opens only inside the node's TEE.",
  "Client calls submitJob() and funds move into escrow.",
  "The node runs the job inside the TEE and encrypts the result back to the client's ML-KEM key.",
  "The node signs a receipt (job id, input hash, output hash, GPU time, attestation digest) with ML-DSA-44 + ECDSA.",
  "The orchestrator verifies receipts off-chain and builds a Merkle tree per epoch.",
  "The epoch root is signed with ML-DSA and verified on-chain once per epoch by PQEpochVerifier.",
  "Escrow releases after the dispute window, and the same root is anchored to Bitcoin.",
];

export const epochRationale =
  "Verifying ML-DSA in Solidity costs roughly 0.85-1.2M gas per signature. One verification per epoch covers thousands of receipts.";

export interface ArchitectureLayer {
  name: string;
  components: readonly string[];
}

export const architectureLayers: readonly ArchitectureLayer[] = [
  {
    name: "Bitcoin",
    components: [
      "Rune per GPU pool",
      "Per-epoch anchor: SHA-256 Merkle root + ML-DSA digest in OP_RETURN",
      "Treasury in fresh script-hash outputs, no address reuse",
      "Ready to migrate to P2MR (BIP-360) once active",
    ],
  },
  {
    name: "Robinhood Chain",
    components: [
      "PoolFactory, BondingCurve, JobMarket and Escrow",
      "OperatorRegistry (PQ public key hashes), Staking and Slashing",
      "PQEpochVerifier, PQ Smart Account (ERC-4337) and PQ Vault",
      "PrivacyPool (hash commitments + STARK proofs) and RevenueSplitter",
    ],
  },
  {
    name: "Off-chain",
    components: [
      "Node Agent with ML-DSA + ML-KEM keypairs per node",
      "Orchestrator and TEE attestation service",
      "Encrypted storage (AES-256-GCM, keys wrapped with ML-KEM-768)",
      "Client SDK (TypeScript + Python), indexer and web app",
    ],
  },
];
