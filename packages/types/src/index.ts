/** Shared domain types for SHARD256 across web, SDK, and off-chain services. */

export type Hex = `0x${string}`;

export type JobTemplateId = "robot-sim" | "synthetic-data" | "vla-finetune" | "general-inference";

export interface PoolSummary {
  id: string;
  name: string;
  runeTicker: string;
  template: string;
  gpu: { model: string; count: number; vramGb: number };
  region: string;
  pqSecured: boolean;
  uptimePct: number;
  /** Revenue of the last settled epoch, in wei. */
  epochRevenueWei: string;
  /** Current curve price of one Rune unit, in wei. */
  priceWei: string;
  /** Share of the curve that has been bought, 0 to 1. */
  curveProgress: number;
}

export interface CurvePoint {
  supply: number;
  priceWei: string;
}

export interface EpochRecord {
  epoch: number;
  jobs: number;
  revenueWei: string;
  settlementTx: Hex | null;
  bitcoinAnchorTx: string | null;
}

export interface PoolDetail extends PoolSummary {
  curveAddress: Hex;
  operator: {
    address: Hex;
    mldsaKeyFingerprint: string;
    mlkemKeyFingerprint: string;
    /** SHA-256 of the node's ML-KEM-768 + X25519 public key, as registered in OperatorRegistry. */
    mlkemKeyHash: Hex;
  };
  /** The node's full hybrid ML-KEM-768 + X25519 public key, served off-chain. */
  mlkemPublicKey: string;
  curve: readonly CurvePoint[];
  epochs: readonly EpochRecord[];
}

export type JobStage = "escrowed" | "running" | "receipt_signed" | "epoch_settled" | "anchored" | "failed";

export interface JobStatus {
  jobId: string;
  poolId: string;
  stage: JobStage;
  submitTx: Hex | null;
  epoch: number | null;
  bitcoinAnchorTx: string | null;
}

export interface ReceiptCheck {
  mldsaValid: boolean;
  ecdsaValid: boolean;
  inEpochRoot: boolean;
  anchored: boolean;
}

export interface Receipt {
  jobId: string;
  poolId: string;
  inputHash: string;
  outputHash: string;
  gpuSeconds: number;
  attestationDigest: string;
  epoch: number | null;
  epochRoot: string | null;
  settlementTx: Hex | null;
  bitcoinAnchorTx: string | null;
  checks: ReceiptCheck;
}

export interface Position {
  poolId: string;
  poolName: string;
  runeTicker: string;
  balance: string;
  claimableWei: string;
}

export type OperatorStage = "registered" | "pool_commit" | "pool_reveal" | "live" | "failed";

export interface OperatorStatus {
  address: Hex;
  stage: OperatorStage;
  poolId: string | null;
  nodeOnline: boolean;
  mldsaKeyFingerprint: string;
  mlkemKeyFingerprint: string;
  stakeWei: string;
  earnedWei: string;
  slashedWei: string;
  etchCommitTx: string | null;
  etchRevealTx: string | null;
  confirmations: number;
}
