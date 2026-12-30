/** Shared domain types for SHARDS256 across web, SDK, and off-chain services. */

export type Hex = `0x${string}`;

export const JOB_TEMPLATE_IDS = ["robot-sim", "synthetic-data", "vla-finetune", "general-inference"] as const;
export type JobTemplateId = (typeof JOB_TEMPLATE_IDS)[number];

/** Seconds between two heartbeats of a node. The agent sends them, and the API turns them into uptime. */
export const NODE_HEARTBEAT_SECONDS = 60;

export type PoolLaunchStatus = "requested" | "commit" | "reveal" | "live" | "failed";

export interface PoolSummary {
  id: string;
  name: string;
  runeTicker: string;
  template: JobTemplateId;
  /** As the operator registered it onchain. */
  gpuSpecs: string;
  region: string;
  /** The operator's attested ML-DSA and ML-KEM keys are active: registered, and not suspended. */
  pqSecured: boolean;
  /** Null until the node has reported heartbeats. */
  uptimePct: number | null;
  /** Payments released from the newest epoch with a released job, in wei. Null when there is none. */
  epochRevenueWei: string | null;
  /** Current curve price of one whole Rune, in wei. */
  priceWei: string;
  /** Share of the curve that has been bought, 0 to 1. */
  curveProgress: number;
  /** Current launch status of the pool. */
  launchStatus?: PoolLaunchStatus;
  /** Overall launch progress percentage (0-100). */
  launchProgress?: number;
  /** Optional launchpad description and social links set by the operator. */
  description?: string | null;
  websiteUrl?: string | null;
  xUrl?: string | null;
  telegramUrl?: string | null;
  discordUrl?: string | null;
  hasLogo?: boolean;
}

export interface CurvePoint {
  /** Whole Runes sold. */
  supply: number;
  priceWei: string;
}

export interface EpochRecord {
  epoch: number;
  /** Jobs of the pool that were settled with this epoch. */
  jobs: number;
  /** Payments released from those jobs so far. */
  revenueWei: string;
  settlementTx: Hex;
  bitcoinAnchorTx: string | null;
}

export interface PoolTradePoint {
  txHash: Hex;
  trader: Hex;
  time: string;
  side: "buy" | "sell";
  priceWei: string;
  weiAmount: string;
  runeAmount: string;
}

export interface PoolHolder {
  address: Hex;
  balance: string;
}

export interface PoolDetail extends PoolSummary {
  curveAddress: Hex | null;
  tokenAddress: Hex | null;
  /** Rune ID on Bitcoin, as in `840000:1`. Null until the Rune is confirmed. */
  runeId: string | null;
  etchCommitTx?: string | null;
  etchRevealTx?: string | null;
  etchCommitAddress?: string | null;
  etchRequiredSats?: string | null;
  /** Decimals of the Rune. */
  divisibility: number;
  feeBps: number;
  operator: {
    address: Hex;
    /** SHA-256 of the node's ML-DSA-44 public key, as registered in OperatorRegistry. */
    mldsaKeyHash: Hex;
    /** SHA-256 of the node's ML-KEM-768 + X25519 public key, as registered in OperatorRegistry. */
    mlkemKeyHash: Hex;
  };
  /** The node's full hybrid ML-KEM-768 + X25519 public key, served off-chain. Null until the node has sent it. */
  mlkemPublicKey: Hex | null;
  curve: readonly CurvePoint[];
  trades?: readonly PoolTradePoint[];
  holders?: readonly PoolHolder[];
  epochs: readonly EpochRecord[];
}

export type JobStage = "escrowed" | "running" | "receipt_signed" | "epoch_settled" | "anchored" | "failed";

/** `refundable`: the job was declined or a dispute was won, and the client can take the payment back. */
export type EscrowState = "held" | "settled" | "disputed" | "released" | "refundable" | "refunded";

export interface JobStatus {
  jobId: string;
  poolId: string;
  stage: JobStage;
  escrow: EscrowState;
  /** Unix seconds. From then on the client can take back the payment of a job that was never settled. */
  refundableAt: number;
  submitTx: Hex;
  epoch: number | null;
  bitcoinAnchorTx: string | null;
}

export interface ClientJobSummary extends JobStatus {
  poolName: string;
  runeTicker: string;
  paymentWei: string;
  createdAt: string;
}

export interface Receipt {
  signed: SignedReceipt;
  /** Receipt root PQEpochVerifier accepted for the epoch. */
  epochRoot: Hex | null;
  settlementTx: Hex | null;
}

export interface Position {
  poolId: string;
  poolName: string;
  runeTicker: string;
  /** In the smallest unit. `divisibility` is the number of decimals. */
  balance: string;
  divisibility: number;
  claimableWei: string;
  /** Arguments of the claim. Null until an epoch with this holder's allocation is final. */
  claim: { epoch: number; cumulativeWei: string; proof: MerkleProof } | null;
}

export type OperatorStage = "registered" | "pool_commit" | "pool_reveal" | "live" | "failed";

export interface OperatorStatus {
  address: Hex;
  stage: OperatorStage;
  poolId: string | null;
  /** Suspended operators cannot take new work. */
  suspended: boolean;
  /** Null until the node has reported heartbeats. */
  nodeOnline: boolean | null;
  mldsaKeyHash: Hex;
  mlkemKeyHash: Hex;
  /** Everything that can still be slashed, including stake that is being withdrawn. */
  stakeWei: string;
  earnedWei: string;
  slashedWei: string;
  etchCommitTx: string | null;
  etchRevealTx: string | null;
  etchCommitAddress?: string | null;
  etchRequiredSats?: string | null;
  confirmations: number;
}

export type SlashReason = "missed_deadline" | "attestation_failure" | "invalid_receipt_signature";

/** A slash the protocol prepared or proposed onchain. The operator can contest it until `phaseEndsAt`. */
export interface SlashCase {
  jobId: Hex;
  reason: SlashReason;
  status: "pending" | "proposed" | "contested" | "upheld" | "dismissed" | "executed" | "no_stake";
  /** Null until the case is onchain. */
  caseId: string | null;
  amountWei: string | null;
  phaseEndsAt: string | null;
  /** The JSON file whose SHA-256 is onchain, byte for byte. */
  evidence: string;
  evidenceHash: Hex;
}

/** What a job input is encrypted for. A payload cannot be moved to another job, pool or client. */
export interface InputBinding {
  purpose: "input";
  chainId: number;
  jobMarket: Hex;
  poolId: Hex;
  template: JobTemplateId;
  client: Hex;
  /** Hybrid ML-KEM-768 + X25519 key the node encrypts the result to. */
  resultPublicKey: Hex;
}

/** What a job result is encrypted for. */
export interface ResultBinding {
  purpose: "result";
  chainId: number;
  jobMarket: Hex;
  jobId: Hex;
}

export type PayloadBinding = InputBinding | ResultBinding;

/** Everything needed, besides the secret key, to decrypt a payload. Its hash is recorded on-chain or in the receipt. */
export interface PayloadManifest {
  version: 1;
  binding: PayloadBinding;
  recipientKeyHash: Hex;
  /** Hybrid ML-KEM-768 + X25519 encapsulation. */
  kemCiphertext: Hex;
  plaintextBytes: number;
  wrapIv: Hex;
  /** AES-256 data key, encrypted under a key derived from the hybrid shared secret. */
  wrappedKey: Hex;
  ciphertextHash: Hex;
}

/** Body of `POST /uploads`. */
export interface UploadRequest {
  manifest: PayloadManifest;
  /** Signature of the client's wallet over `uploadMessage`. */
  signature: Hex;
}

/** Where to send the ciphertext, with one PUT request. The URL is a short-lived permission for this file only. */
export interface UploadTicket {
  uploadUrl: string;
}

/** An encrypted file with everything, besides the secret key, that opens it. */
export interface PayloadDownload {
  manifest: PayloadManifest;
  /** Short-lived address of the ciphertext. */
  downloadUrl: string;
}

/** The API has read the stored file, and it matches its manifest. */
export interface VerifiedUpload {
  /** Goes into `JobMarket.submitJob`. */
  uri: string;
}

/** A secret encrypted with AES-256-GCM under a key that scrypt derives from a passphrase. */
export interface SealedSecret {
  salt: Hex;
  iv: Hex;
  ciphertext: Hex;
}

/** File the client keeps to open its results. The secret key inside is encrypted with a passphrase. */
export interface ResultKeyBackup extends SealedSecret {
  format: "shards256-result-key";
  version: 1;
  publicKey: Hex;
}

export interface HybridSignature {
  mldsa: Hex;
  /** 65 bytes: r, s, v. */
  ecdsa: Hex;
}

/** Fields a node signs after a job. Times are Unix seconds. */
export interface ReceiptBody {
  chainId: number;
  jobMarket: Hex;
  jobId: Hex;
  poolId: Hex;
  operator: Hex;
  /** Manifest hash of the input, as recorded by JobMarket. */
  inputHash: Hex;
  /** Manifest hash of the encrypted result. */
  outputHash: Hex;
  /** SHA-256 of the attestation report that was registered with the node keys. */
  attestationDigest: Hex;
  gpuSeconds: number;
  startedAt: number;
  finishedAt: number;
}

/** What the protocol keys sign once per epoch. */
export interface EpochBody {
  chainId: number;
  epochVerifier: Hex;
  number: number;
  /** Unix seconds. */
  closedAt: number;
  receiptRoot: Hex;
  /** All zeros when the epoch has no holder allocations. */
  allocationRoot: Hex;
}

/** Everything a holder ever earned in one pool. Cumulative, so one claim with the newest proof pays all earlier epochs. */
export interface AllocationLeaf {
  chainId: number;
  revenueSplitter: Hex;
  poolId: Hex;
  holder: Hex;
  cumulativeWei: string;
}

export interface MerkleProof {
  leafIndex: number;
  leafCount: number;
  siblings: readonly Hex[];
}

/** A receipt with everything a client needs to verify it without trusting the API. */
export interface SignedReceipt {
  body: ReceiptBody;
  signature: HybridSignature;
  /** Full ML-DSA-44 public key. The verifier checks it against the hash in OperatorRegistry. */
  mldsaPublicKey: Hex;
  /** Null until the epoch closes. */
  epoch: { number: number; proof: MerkleProof } | null;
  bitcoinAnchorTx: string | null;
}

/** Protocol parameters, read from the contracts. Amounts are in wei and periods in seconds. */
export interface ProtocolConfig {
  chainId: number;
  /** Block the values were read at. */
  block: number;
  contracts: {
    operatorRegistry: Hex;
    operatorStaking: Hex;
    poolFactory: Hex;
    jobMarket: Hex;
    epochVerifier: Hex;
    revenueSplitter: Hex;
  };
  /** True while the guardian has stopped new jobs, or epochs. */
  jobsPaused: boolean;
  epochsPaused: boolean;
  revenue: { operatorBps: number; holderBps: number; treasuryBps: number };
  jobs: {
    minimumPaymentWei: string;
    executionSeconds: number;
    settlementSeconds: number;
    disputeSeconds: number;
    resolutionSeconds: number;
  };
  staking: { minimumWei: string; unbondingSeconds: number };
  /** `accepted` counts the epochs whose signatures PQEpochVerifier has checked. */
  epochs: { accepted: number; challengeSeconds: number };
  pools: { feeBps: number; divisibility: number; supply: string; templates: readonly JobTemplateId[] };
  bitcoin: { confirmations: number; anchoredEpochs: number };
  maxUploadBytes: number;
}

export interface NodePublicKeys {
  /** Uncompressed secp256k1 key, 65 bytes. */
  ecdsaPublicKey: Hex;
  mldsaPublicKey: Hex;
  /** ML-KEM-768 key followed by an X25519 key. */
  mlkemPublicKey: Hex;
}

/** File an operator sends to the approver, who checks it before allowing these keys onchain. */
export interface NodeRegistration extends NodePublicKeys {
  format: "shards256-node-registration";
  version: 1;
  chainId: number;
  operatorRegistry: Hex;
  /** Wallet that will call registerOperator or rotateKeys. */
  operator: Hex;
  /** TEE report, or on testnet the plain statement that there is none. */
  attestation: Hex;
  /** Made with the two signing keys in this file. */
  signature: HybridSignature;
}

/** Asks for the approval of node keys on testnet. */
export interface ApprovalRequest {
  registration: NodeRegistration;
  /** Signature of the operator's wallet over `approvalMessage`. */
  walletSignature: Hex;
}

/** What a node signs to prove who sends a request to the API. */
export interface NodeRequest {
  chainId: number;
  /** Binds the signature to one deployment. */
  operatorRegistry: Hex;
  operator: Hex;
  method: "GET" | "POST";
  path: string;
  /** Unix seconds. */
  sentAt: number;
  /** SHA-256 of the request body, also when it is empty. */
  bodyHash: Hex;
}

/** An open job, as a node receives it. Times are Unix seconds. */
export interface NodeJob {
  jobId: Hex;
  poolId: Hex;
  client: Hex;
  template: JobTemplateId;
  payloadHash: Hex;
  payloadUri: string;
  submittedAt: number;
  deadline: number;
  started: boolean;
}
