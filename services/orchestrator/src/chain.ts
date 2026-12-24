import { jobMarketAbi, operatorRegistryAbi, operatorStakingAbi, pqEpochVerifierAbi, revenueSplitterAbi } from "@shards256/contracts-sdk";
import type { EpochBody, Hex, HybridSignature, MerkleProof, ReceiptBody, SlashReason } from "@shards256/types";
import { createPublicClient, createWalletClient, defineChain, http, type Abi, type Address } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";

const CONFIRMATION_TIMEOUT_MS = 60_000;

/** Order of JobMarket.Status. */
const JOB_STATUS = ["none", "open", "settled", "disputed", "rejected", "released", "refunded"] as const;
/** Order of OperatorStaking.CaseStatus. */
const CASE_STATUS = ["none", "proposed", "contested", "upheld", "dismissed", "executed"] as const;
/** Values of OperatorStaking.SlashReason. */
const SLASH_REASON: Record<SlashReason, number> = { missed_deadline: 0, attestation_failure: 1, invalid_receipt_signature: 2 };

export interface ChainOptions {
  rpcUrl: string;
  chainId: number;
  jobMarket: Address;
  operatorRegistry: Address;
  operatorStaking: Address;
  epochVerifier: Address;
  revenueSplitter: Address;
  /** Signs epochs and pays for their transactions. */
  privateKey: Hex;
  /** Proposes slashes and pays for those transactions. */
  slasherPrivateKey: Hex;
}

/** Direct contract access. Decisions about money are based on these reads, not on the database. */
export function connectChain(options: ChainOptions) {
  const account = privateKeyToAccount(options.privateKey);
  const slasher = privateKeyToAccount(options.slasherPrivateKey);
  const transport = http(options.rpcUrl, { batch: true });
  const chain = defineChain({
    id: options.chainId,
    name: "Robinhood Chain",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [options.rpcUrl] } },
  });
  const client = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ chain, transport });
  const market = { address: options.jobMarket, abi: jobMarketAbi } as const;
  const registry = { address: options.operatorRegistry, abi: operatorRegistryAbi } as const;
  const staking = { address: options.operatorStaking, abi: operatorStakingAbi } as const;
  const verifier = { address: options.epochVerifier, abi: pqEpochVerifierAbi } as const;

  /** Simulates, sends and waits. A call that would revert is not sent. */
  async function send(
    call: { address: Address; abi: Abi; functionName: string; args: readonly unknown[] },
    from: PrivateKeyAccount = account,
  ): Promise<Hex> {
    const { request } = await client.simulateContract({ ...call, account: from });
    // Always the next unused nonce, so a repeat after a lost answer replaces the first transaction instead of following it.
    const nonce = await client.getTransactionCount({ address: from.address, blockTag: "latest" });
    const hash = await wallet.writeContract({ ...request, nonce });
    const { status } = await client.waitForTransactionReceipt({ hash, timeout: CONFIRMATION_TIMEOUT_MS });
    if (status !== "success") throw new Error(`${call.functionName} reverted in ${hash}`);
    return hash;
  }

  const epochArgs = ({ number, closedAt, receiptRoot, allocationRoot }: EpochBody, { mldsa, ecdsa }: HybridSignature) =>
    [BigInt(number), BigInt(closedAt), receiptRoot, allocationRoot, mldsa, ecdsa] as const;

  return {
    signer: account.address,
    chainId: () => client.getChainId(),
    /** Unix seconds of the newest block. */
    now: async () => Number((await client.getBlock()).timestamp),

    blockNumber: () => client.getBlockNumber(),

    job: async (jobId: Hex) => {
      const job = await client.readContract({ ...market, functionName: "getJob", args: [jobId] });
      return { ...job, status: JOB_STATUS[job.status] ?? "none" };
    },
    jobParameters: async () => {
      const [, , , disputeSeconds] = await client.readContract({ ...market, functionName: "parameters" });
      return { disputeSeconds };
    },
    nodeKeys: (operator: Hex, at: number) => client.readContract({ ...registry, functionName: "keysAt", args: [operator, BigInt(at)] }),

    approvedKeySet: (operator: Hex) => client.readContract({ ...registry, functionName: "approvedKeySet", args: [operator] }),
    approveKeySet: (operator: Hex, keySetHash: Hex, approverKey: Hex) =>
      send({ ...registry, functionName: "approveKeySet", args: [operator, keySetHash] }, privateKeyToAccount(approverKey)),

    epochSigner: async () => (await client.readContract({ ...verifier, functionName: "signer" })).ecdsaSigner,
    nextEpoch: async () => Number(await client.readContract({ ...verifier, functionName: "nextEpoch" })),
    challengeSeconds: () => client.readContract({ ...verifier, functionName: "challengePeriod" }),
    epoch: (number: number) => client.readContract({ ...verifier, functionName: "getEpoch", args: [BigInt(number)] }),
    treasury: () => client.readContract({ address: options.revenueSplitter, abi: revenueSplitterAbi, functionName: "treasury" }),

    simulateEpoch: async (epoch: EpochBody, signature: HybridSignature): Promise<void> => {
      await client.simulateContract({ ...verifier, functionName: "submitEpoch", args: epochArgs(epoch, signature), account });
    },
    submitEpoch: (epoch: EpochBody, signature: HybridSignature) =>
      send({ ...verifier, functionName: "submitEpoch", args: epochArgs(epoch, signature) }),
    settleJob: (receipt: ReceiptBody, epoch: number, proof: MerkleProof) =>
      send({
        ...market,
        functionName: "settleJob",
        args: [
          receipt.jobId,
          {
            outputHash: receipt.outputHash,
            attestationDigest: receipt.attestationDigest,
            gpuSeconds: BigInt(receipt.gpuSeconds),
            startedAt: BigInt(receipt.startedAt),
            finishedAt: BigInt(receipt.finishedAt),
          },
          { epoch: BigInt(epoch), leafIndex: BigInt(proof.leafIndex), leafCount: BigInt(proof.leafCount), siblings: proof.siblings },
        ],
      }),
    releaseJob: (jobId: Hex) => send({ ...market, functionName: "releaseJob", args: [jobId] }),
    refundJob: (jobId: Hex) => send({ ...market, functionName: "refundJob", args: [jobId] }),

    canSlash: async () => {
      const role = await client.readContract({ ...staking, functionName: "SLASHER_ROLE" });
      return client.readContract({ ...staking, functionName: "hasRole", args: [role, slasher.address] });
    },
    minimumStake: async () => (await client.readContract({ ...staking, functionName: "parameters" }))[0],
    /** Everything that can still be slashed, including stake that is being withdrawn. */
    stakeOf: async (operator: Hex) => {
      const [bonded, unbonding] = await client.readContract({ ...staking, functionName: "stakes", args: [operator] });
      return bonded + unbonding;
    },
    slashCaseCount: () => client.readContract({ ...staking, functionName: "slashCaseCount" }),
    slashCase: async (caseId: bigint) => {
      const [, amount, phaseEndsAt, , status, evidenceHash] = await client.readContract({ ...staking, functionName: "slashCases", args: [caseId] });
      return { amount, phaseEndsAt, status: CASE_STATUS[status] ?? "none", evidenceHash };
    },
    proposeSlash: (operator: Hex, reason: SlashReason, amount: bigint, evidenceHash: Hex) =>
      send({ ...staking, functionName: "proposeSlash", args: [operator, SLASH_REASON[reason], amount, evidenceHash] }, slasher),
    executeSlash: (caseId: bigint) => send({ ...staking, functionName: "executeSlash", args: [caseId] }, slasher),
    dismissSlash: (caseId: bigint) => send({ ...staking, functionName: "dismissSlash", args: [caseId] }, slasher),
  };
}

export type Chain = ReturnType<typeof connectChain>;
export type OnchainJob = Awaited<ReturnType<Chain["job"]>>;
export type OnchainSlashCase = Awaited<ReturnType<Chain["slashCase"]>>;
export type OnchainKeys = Awaited<ReturnType<Chain["nodeKeys"]>>;
