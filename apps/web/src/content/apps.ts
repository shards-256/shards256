/**
 * Copy for the web app. Voice: one-word menu items, a category eyebrow, a short title,
 * one plain sentence, and verbs on buttons.
 */

export type AppPageId = "explore" | "submit" | "receipts" | "operator" | "holder" | "readiness";

export interface AppPage {
  id: AppPageId;
  /** Path segment under /apps. Empty for the app home. */
  segment: string;
  navLabel: string;
  eyebrow: string;
  title: string;
  summary: string;
}

/** The web app pages named in the SHARD256 brief, in the brief's order. */
export const appPages: readonly AppPage[] = [
  {
    id: "explore",
    segment: "",
    navLabel: "Explore",
    eyebrow: "Pools",
    title: "Explore pools",
    summary: "GPU pools, each launched as a Rune on Bitcoin. Prices follow the pool's bonding curve, before fees.",
  },
  {
    id: "submit",
    segment: "submit",
    navLabel: "Submit job",
    eyebrow: "Compute",
    title: "Submit a job",
    summary: "Your data is encrypted in this browser with ML-KEM-768 + AES-256 before upload. Only the node's enclave can open it.",
  },
  {
    id: "receipts",
    segment: "receipts",
    navLabel: "Receipts",
    eyebrow: "Proof",
    title: "Receipt explorer",
    summary: "Check one job: its ML-DSA signature, the epoch Merkle root it landed in and the Bitcoin anchor. No wallet needed.",
  },
  {
    id: "operator",
    segment: "operator",
    navLabel: "Operator",
    eyebrow: "Operators",
    title: "Operator dashboard",
    summary: "Register a GPU node with its post-quantum identity, launch its pool and track stake, earnings and slashing.",
  },
  {
    id: "holder",
    segment: "holder",
    navLabel: "Holder",
    eyebrow: "Holders",
    title: "Holder dashboard",
    summary: "Pool Runes you hold and the revenue you can claim from settled epochs.",
  },
  {
    id: "readiness",
    segment: "readiness",
    navLabel: "Readiness",
    eyebrow: "Transparency",
    title: "Quantum readiness",
    summary: "Which layers are post-quantum today, which are PQ-ready and which are still classical.",
  },
];

export const getAppPage = (id: AppPageId): AppPage => {
  const page = appPages.find((candidate) => candidate.id === id);
  if (!page) throw new Error(`Unknown app page: ${id}`);
  return page;
};

export const appShellCopy = {
  backToSite: "Back to site",
  walletPrompt: {
    title: "Connect your wallet to continue",
    body: "Your wallet works as your login. Connecting only shares your public address. Nothing is paid or signed until you approve it in your wallet.",
  },
  wrongNetwork: {
    title: (network: string) => `Switch to ${network}`,
    body: "Your wallet is on a different network. Use the button below, then approve the switch in your wallet.",
  },
} as const;

export const dataStateCopy = {
  loading: "Loading",
  unavailable: {
    title: "We can't load this right now",
    body: "Our servers didn't answer in time. Your funds and data are safe. Please try again in a moment.",
  },
  notFound: {
    title: "Nothing here yet",
    body: "We couldn't find anything at this address. Check the link and try again.",
  },
  retry: "Try again",
} as const;

export const exploreCopy = {
  allWorkloads: "All workloads",
  workloadLabel: "Workload",
  pqOnly: "PQ-Secured only",
  columns: { pool: "Pool", gpu: "GPU", uptime: "Uptime", revenue: "Revenue, last epoch", price: "Curve price", curve: "Sold" },
  pqBadge: "PQ-Secured",
  empty: {
    title: "No pools yet",
    body: "GPU pools show up here as soon as the first verified operator opens one. Check back soon.",
  },
  noMatch: {
    title: "No pools match your filters",
    body: "Try another workload, or turn off \"PQ-Secured only\" to see every pool.",
  },
  clearFilters: "Clear filters",
} as const;

export const poolCopy = {
  back: "All pools",
  stats: { price: "Price", curve: "Curve sold", uptime: "Uptime", revenue: "Last epoch revenue" },
  curveTitle: "Bonding curve",
  curveLabel: "Price by supply sold",
  epochsTitle: "Epochs",
  epochColumns: { epoch: "Epoch", jobs: "Jobs", revenue: "Revenue", settlement: "Settlement", anchor: "Bitcoin anchor" },
  noEpochs: "No payout rounds yet. An epoch is one payout round; the first one appears after this pool's first jobs are settled.",
  operatorTitle: "Operator",
  operatorRows: { address: "Address", explorer: "View on explorer", mldsa: "ML-DSA-44 key", mlkem: "ML-KEM-768 key", gpu: "GPU", region: "Region" },
  submitJob: "Submit a job to this pool",
} as const;

export const tradeCopy = {
  title: "Trade",
  buy: "Buy",
  sell: "Sell",
  amountLabel: { buy: (symbol: string) => `Amount (${symbol})`, sell: () => "Amount (Rune)" },
  slippageLabel: "Max slippage",
  slippageOptions: [0.005, 0.01, 0.03],
  privateLabel: "Buy privately",
  privateHint: "Routes the purchase through the STARK privacy pool, so your address is not linked to the position.",
  submit: { buy: "Buy", sell: "Sell" },
  pending: "Approve in your wallet",
  confirming: "Waiting for the network",
  success: "Done. Your trade went through.",
  rejected: "You declined in your wallet, so nothing was spent.",
  failed: "The trade didn't go through, so nothing was spent. Please try again.",
  viewTx: "View transaction",
} as const;

export const submitCopy = {
  formTitle: "New job",
  poolLabel: "Pool",
  poolPlaceholder: "Choose a pool",
  workloadLabel: "Workload",
  fileLabel: "Data",
  fileEmpty: "Choose a dataset or model",
  fileHint: "Locked (encrypted) in this browser before it is uploaded",
  fileTooLarge: (limit: string) => `This file is too big. The limit is ${limit}.`,
  paymentLabel: (symbol: string) => `Payment (${symbol})`,
  paymentHint: "Your payment is held safely and only released after your job is finished and checked.",
  submit: "Encrypt and submit",
  encryptionBadge: "Encrypted with ML-KEM-768 + AES-256",
  trackerTitle: "Job status",
  trackerLabel: "Job progress",
  jobIdLabel: "Job id",
  newJob: "Submit another job",
  checkReceipt: "Check the receipt",
  steps: {
    verify: "Check the pool's security key",
    resultKey: "Create your private result key (free)",
    encrypt: "Lock your file in this browser",
    upload: "Upload the locked file",
    escrow: "Pay into escrow (held until the job is done)",
    running: "Running on the GPU, inside a sealed enclave",
    receipt: "Proof of work signed by the GPU node",
    settled: "Payment round settled on Robinhood Chain",
    anchored: "Recorded on Bitcoin",
  },
  errors: {
    noKey: "This pool isn't ready to take jobs yet. Nothing was sent or paid. Please pick another pool.",
    keyMismatch: "We stopped to keep your data safe: this pool's security key doesn't match its official record. Nothing was sent or paid.",
    keyDenied: "You declined the signature, so we stopped. Nothing was sent or paid. Try again when you're ready.",
    encrypt: "We couldn't lock your file in this browser. Nothing was uploaded. Please try again or use a smaller file.",
    upload: "Your file couldn't be uploaded. Nothing was paid. Check your connection and try again.",
    rejected: "You declined the payment in your wallet, so nothing was paid.",
    failed: "This job didn't finish. Your payment is returned automatically once the review period ends.",
  },
} as const;

export const holderCopy = {
  positionsTitle: "Positions",
  columns: { pool: "Pool", balance: "Balance", claimable: "Claimable" },
  claim: "Claim",
  claiming: "Claiming",
  empty: {
    title: "You don't hold any pool Runes yet",
    body: "When you buy into a pool, it shows up here together with the earnings you can collect.",
  },
  claimFailed: "Claim didn't go through. Nothing was lost. Please try again.",
  claimRejected: "You declined in your wallet.",
  explore: "Explore pools",
  walletTitle: "Wallet",
  viewOnExplorer: "View on explorer",
  smartAccount: {
    title: "Upgrade to a PQ Smart Account",
    body: "An ERC-4337 account that needs your ECDSA signature and a Falcon-512 or ML-DSA-44 signature on every transaction.",
    action: "How the upgrade works",
  },
} as const;

export const operatorCopy = {
  register: {
    title: "Register a node",
    body: "Run the node agent first. It creates the node's ML-DSA-44, ML-KEM-768 and ECDSA keys inside the enclave and prints the values below. Registration is limited to whitelisted operators for now.",
    fields: {
      gpu: "GPU",
      gpuPlaceholder: "8x H100 80GB",
      region: "Region",
      regionPlaceholder: "eu-west",
      ecdsaKey: "ECDSA public key",
      mldsaHash: "ML-DSA-44 key hash",
      mlkemHash: "ML-KEM-768 key hash",
      attestation: "Attestation report",
      poolName: "Pool name",
      runeTicker: "Rune ticker",
      template: "Workload",
    },
    hexHint: "Copy this from the node agent. It starts with 0x.",
    tickerHint: "Letters only, 12 to 26 characters",
    submit: "Register and launch pool",
    agentGuide: "Node agent guide",
  },
  trackerTitle: "Launch status",
  trackerLabel: "Pool launch progress",
  steps: {
    register: "Register operator on Robinhood Chain",
    createPool: "Create pool",
    commit: "Etch commit on Bitcoin",
    reveal: "Etch reveal on Bitcoin",
    live: "Pool is live",
  },
  confirmations: (count: number, required: number) => `${Math.min(count, required)} of ${required} confirmations`,
  dashboard: {
    title: "Node",
    stats: { status: "Node", stake: "Stake", earned: "Earned", slashed: "Slashed" },
    online: "Online",
    offline: "Offline",
    keysTitle: "Keys",
    keys: { mldsa: "ML-DSA-44 fingerprint", mlkem: "ML-KEM-768 fingerprint" },
    rotate: "Rotate keys",
    rotateHint: "Run the node agent with the rotate command. The new key hashes are registered in one transaction.",
    viewPool: "View pool",
  },
  errors: {
    rejected: "You declined in your wallet, so nothing was registered. Submit again when you're ready.",
    failed: "Something went wrong during the launch. Open the transaction to see what happened, then try again.",
    invalidHex: "This should start with 0x followed by numbers and the letters a to f. Copy it again from the node agent.",
    invalidTicker: "Use 12 to 26 capital letters, A to Z, with no spaces.",
    required: "Please fill in this field.",
  },
} as const;

/** Bitcoin confirmations required before an etch step counts as done. */
export const ETCH_CONFIRMATIONS = 6;

export const receiptsCopy = {
  searchLabel: "Job id",
  searchPlaceholder: "0x...",
  search: "Verify",
  notFound: {
    title: "We couldn't find that receipt",
    body: "Check the job ID. If the job is new, its receipt appears once its payout round (epoch) is settled.",
  },
  invalid: "A job ID starts with 0x followed by 64 numbers and letters a to f.",
  checksTitle: "Checks",
  checks: {
    mldsaValid: "Node signature (ML-DSA-44)",
    ecdsaValid: "Node signature (ECDSA)",
    inEpochRoot: "In an epoch root verified by PQEpochVerifier",
    anchored: "Anchored to Bitcoin",
  },
  pass: "Valid",
  fail: "Not valid",
  pending: "Pending",
  detailsTitle: "Receipt",
  rows: {
    pool: "Pool",
    epoch: "Epoch",
    gpuTime: "GPU time",
    inputHash: "Input hash",
    outputHash: "Output hash",
    attestationDigest: "Attestation digest",
    epochRoot: "Epoch Merkle root",
    settlement: "Settlement",
    anchor: "Bitcoin anchor",
  },
} as const;

export const unavailableActionCopy = {
  title: "Coming soon",
  body: (network: string) =>
    `This feature isn't open on ${network} yet. Nothing is wrong on your side, and no funds are affected. You can still browse pools and check receipts.`,
  action: "Explore pools",
} as const;

export const errorPageCopy = {
  title: "Something went wrong on our side",
  body: "This page ran into an unexpected problem. Your funds and data are safe. Please try again, or come back in a few minutes.",
  retry: "Try again",
  home: "Go to the home page",
} as const;

export const notFoundCopy = {
  eyebrow: "404",
  title: "This page doesn't exist",
  body: "The link may be old or mistyped. Use the buttons below to get back on track.",
  home: "Go to the home page",
  app: "Open the app",
} as const;
