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

/** The web app pages named in the SHARDS256 brief, in the brief's order. */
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
  notReported: "Not reported",
  noRevenue: "None yet",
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
  amountLabel: (symbol: string) => `Amount (${symbol})`,
  balance: (amount: string, symbol: string) => `You have ${amount} ${symbol}`,
  sellAll: "Sell all",
  slippageLabel: "Max slippage",
  quote: { output: "You receive, about", minimum: "At least", fee: "Fee, included" },
  quoting: "Asking the contract for a price",
  submit: { buy: "Buy", sell: "Sell" },
  approve: (ticker: string) => `Allow selling ${ticker}`,
  approveHint: "Selling takes two steps: first you allow this amount, then you sell it.",
  success: "Done. Your trade went through.",
  errors: {
    invalidAmount: "Enter an amount as a plain number.",
    tooManyDecimals: (decimals: number) => `This amount can have at most ${decimals} decimals.`,
    balance: "This is more than you have.",
    tooLarge: "The curve cannot take a trade of this size. Try a smaller amount.",
    noQuote: "The contract didn't give a price. Please try again in a moment.",
  },
  closed: {
    paused: "Trading in this pool is paused.",
    unbacked: "Trading is on hold until the Bitcoin reserve of this Rune is confirmed again.",
  },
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
  resultKey: {
    label: "Result key",
    hint: "Your results are locked to this key. Only the file you download and its passphrase can open them. We cannot recover either one.",
    passphrase: (minLength: number) => `Passphrase, at least ${minLength} characters`,
    repeat: "Repeat the passphrase",
    mismatch: "The passphrases don't match.",
    create: "Create and download key",
    creating: "Creating the key",
    failed: "The key couldn't be created in this browser. Please try again.",
    confirm: "I saved the key file and the passphrase",
    fileName: (publicKeyHash: string) => `shards256-result-key-${publicKeyHash.slice(2, 10)}.json`,
  },
  encryptionBadge: "Encrypted with ML-KEM-768 + AES-256",
  trackerTitle: "Job status",
  trackerLabel: "Job progress",
  jobIdLabel: "Job id",
  newJob: "Submit another job",
  checkReceipt: "Check the receipt",
  signHint: "Your wallet asks for a signature. It is free and shows that the file is yours.",
  steps: {
    verify: "Check the pool's security key",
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
    encrypt: "We couldn't lock your file in this browser. Nothing was uploaded. Please try again or use a smaller file.",
    signature: "You declined the signature in your wallet. Nothing was uploaded or paid.",
    uploadLimit: "This wallet has too many uploaded files without a job. They are deleted after a day, so please try again later. Nothing was paid.",
    poolClosed: "This pool stopped taking jobs or changed its security key. Nothing was uploaded or paid. Please start again.",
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
} as const;

export const operatorCopy = {
  register: {
    title: "Register a node",
    body: "The node has an ML-DSA-44, an ML-KEM-768 and an ECDSA key. They have to be approved for your wallet before you can register them.",
    fields: {
      gpu: "GPU",
      gpuPlaceholder: "8x H100 80GB",
      region: "Region",
      regionPlaceholder: "eu-west",
      ecdsaKey: "ECDSA public key",
      mldsaHash: "ML-DSA-44 key hash",
      mlkemHash: "ML-KEM-768 key hash",
      attestation: "Attestation report",
    },
    hexHint: "The node prints this value with register-info. It starts with 0x.",
    submit: "Register node",
    guide: "Operator guide",
    notApproved: "The team hasn't approved any node keys for this wallet yet, so registration is still closed for it. Run register-info on your node and send the file to the team.",
    otherKeys: "These are not the keys that were approved for this wallet. Check each value again.",
    file: {
      label: "Registration file",
      choose: "Choose file",
      generateTestnet: "Generate keys",
      generating: "Generating keys...",
      hint: "register-info writes this file on your node. It holds no secrets.",
      loaded: "Keys filled in from the file",
      generated: "Keys generated and filled in",
      invalidFile: "This is not a registration file. Choose the one that register-info wrote.",
      otherWallet: "This file was made for another wallet. Connect that wallet, or run register-info again with this one.",
    },
  },
  approval: {
    submit: "Request approval",
    signing: "Confirm in your wallet",
    hint: "On testnet any wallet can run a node. Sign a message to have these keys approved. It costs nothing.",
    requested: "Requested. The approval is a transaction on Robinhood Chain, and the next step opens here once it is confirmed.",
    rejected: "The signature was cancelled. Nothing was sent.",
    failed: "The request did not go through. Check that the file comes from a testnet node without a TEE, then try again.",
  },
  rotate: {
    title: "Replace your node keys",
    body: "New keys need an approval for your wallet first. Receipts that were signed with the old keys stay valid.",
    submit: "Replace keys",
  },
  stake: {
    title: "Deposit your stake",
    body: "The stake backs your node's work. Part of it can be slashed if the node breaks the rules.",
    required: "Required stake",
    bonded: "Already deposited",
    unbonding: "Time to withdraw",
    days: (days: number) => `${days} ${days === 1 ? "day" : "days"}`,
    amount: (symbol: string) => `Amount (${symbol})`,
    minimum: (amount: string) => `Deposit at least ${amount} to continue.`,
    submit: "Deposit stake",
  },
  pool: {
    title: "Request your pool",
    body: "The pool's Rune is then etched on Bitcoin. The pool opens once the whole Rune supply is confirmed in the reserve.",
    fields: { poolName: "Pool name", runeTicker: "Rune ticker", template: "Workload" },
    tickerHint: "Letters only, 12 to 26 characters",
    submit: "Request pool",
    noTemplates: "No workload is open for new pools right now.",
  },
  suspended: {
    title: "This operator is suspended",
    body: "The node can't request a pool or take new jobs until the team lifts the suspension.",
  },
  trackerTitle: "Launch status",
  trackerLabel: "Pool launch progress",
  steps: {
    register: "Register node on Robinhood Chain",
    stake: "Deposit stake",
    createPool: "Request pool",
    commit: "Etch commit on Bitcoin",
    reveal: "Etch reveal on Bitcoin",
    live: "Pool is live",
  },
  confirmations: (percent: number) => `${percent}% complete`,
  waitingForEtch: "0% · Waiting for the Bitcoin worker to queue and broadcast the commit transaction.",
  launchFailed: "The etch did not succeed. You can request a new pool once this request is cancelled. Your stake stays deposited.",
  dashboard: {
    title: "Node",
    stats: { status: "Node", stake: "Stake", earned: "Earned", slashed: "Slashed" },
    online: "Online",
    offline: "Offline",
    notReported: "Not reported",
    keysTitle: "Keys",
    keys: { mldsa: "ML-DSA-44 key hash", mlkem: "ML-KEM-768 key hash" },
    rotate: "Rotate keys",
    rotateHint: "Run rotate and then register-info on the node. The new keys need an approval, just like the first ones.",
    viewPool: "View pool",
  },
  slashes: {
    reasons: {
      missed_deadline: "Slash for a missed deadline",
      attestation_failure: "Slash for a wrong attestation report",
      invalid_receipt_signature: "Slash for an invalid receipt signature",
    },
    status: "Status",
    statuses: {
      pending: "Being prepared",
      proposed: "Open to contest",
      contested: "Waiting for a decision",
      upheld: "Upheld",
      dismissed: "Dismissed, nothing was taken",
      executed: "Taken from your stake",
      no_stake: "Not proposed, no stake left",
    },
    job: "Job id",
    amount: "Amount",
    contestUntil: "Contest until",
    decisionUntil: "Decision until",
    evidence: "Download evidence",
    evidenceFile: (jobId: string) => `shards256-slash-${jobId.slice(2, 10)}.json`,
    statement: "Why is this slash wrong?",
    statementHint: "The hash of this text goes onchain and the text is saved as a file. Send that file to the SHARDS256 team, because the arbiter needs to read it.",
    statementFile: (caseId: string) => `shards256-slash-${caseId}-statement.txt`,
    contest: "Contest the slash",
    contested: "The slash is contested. Now send the file with your statement to the team.",
  },
  errors: {
    invalidHex: "This should start with 0x followed by numbers and the letters a to f. Copy it again.",
    invalidTicker: "Use 12 to 26 capital letters, A to Z, with no spaces.",
    tooLong: "This is too long. Please shorten it.",
    required: "Please fill in this field.",
    tickerTaken: "Another pool already uses this ticker.",
  },
} as const;

export const actionCopy = {
  pending: "Approve in your wallet",
  confirming: "Waiting for the network",
  rejected: "You declined in your wallet, so nothing was sent.",
  failed: "The transaction didn't go through. Only the network fee may have been spent. Please try again.",
  viewTx: "View transaction",
} as const;

export const receiptsCopy = {
  searchLabel: "Job id",
  searchPlaceholder: "0x...",
  search: "Verify",
  notFound: {
    title: "We couldn't find that receipt",
    body: "Check the job ID. If the job is new, its receipt appears once the GPU node has finished and signed it.",
  },
  invalid: "A job ID starts with 0x followed by 64 numbers and letters a to f.",
  checksTitle: "Checks",
  checksBody: "Your browser runs these checks. It reads the job, the node's keys and the epoch root from the contracts, and the anchor from Bitcoin.",
  checks: {
    job: "Matches the job in JobMarket",
    mldsa: "Node signature (ML-DSA-44)",
    ecdsa: "Node signature (ECDSA)",
    epoch: "In an epoch root verified by PQEpochVerifier",
    anchor: "Anchored to Bitcoin",
  },
  summary: {
    pass: "Every check passed.",
    pending: "No check failed. Some steps are not finished yet.",
    fail: "At least one check failed. Do not rely on this receipt.",
  },
  checking: "Checking",
  unreadable: "The checks need the network and the Bitcoin explorer, and one of them didn't answer.",
  retry: "Check again",
  notDeployed: (network: string) => `The contracts are not deployed on ${network} yet, so this receipt can't be checked.`,
  pass: "Valid",
  fail: "Not valid",
  pending: "Pending",
  detailsTitle: "Receipt",
  result: {
    title: "Open the result",
    body: "For the client of this job. Your browser downloads the encrypted result and opens it here. The key file and the passphrase are not sent anywhere.",
    keyLabel: "Result key file",
    chooseKey: "Choose file",
    keyEmpty: "The file you downloaded when you submitted the job",
    passphrase: "Passphrase of the key file",
    open: "Open and save",
    opening: "Opening the result",
    fileName: (jobId: string) => `shards256-result-${jobId.slice(2, 10)}.bin`,
    messages: {
      saved: "The result matches its receipt and was saved to your downloads.",
      missing: "There is no result file for this job.",
      unavailable: "We couldn't load the result. Check your connection and try again.",
      keyFile: "This is not a result key file. Choose the shards256-result-key file you saved.",
      otherKey: "This key belongs to another job. Choose the key file you saved for this one.",
      passphrase: "The passphrase is wrong, or the key file was changed.",
      download: "The download stopped. Check your connection and try again.",
      damaged: "The result does not match its receipt, so it was not saved. Do not rely on it.",
    },
  },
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
