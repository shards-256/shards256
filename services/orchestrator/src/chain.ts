import { jobMarketAbi, operatorRegistryAbi, pqEpochVerifierAbi, revenueSplitterAbi } from "@shards256/contracts-sdk";
import type { EpochBody, Hex, HybridSignature, MerkleProof, ReceiptBody } from "@shards256/types";
import { createPublicClient, createWalletClient, defineChain, http, type Abi, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const CONFIRMATION_TIMEOUT_MS = 60_000;

/** Order of JobMarket.Status. */
const JOB_STATUS = ["none", "open", "settled", "disputed", "rejected", "released", "refunded"] as const;

export interface ChainOptions {
  rpcUrl: string;
  chainId: number;
  jobMarket: Address;
  operatorRegistry: Address;
  epochVerifier: Address;
  revenueSplitter: Address;
  /** Signs epochs and pays for the transactions. */
  privateKey: Hex;
}

/** Direct contract access. Decisions about money are based on these reads, not on the database. */
export function connectChain(options: ChainOptions) {
  const account = privateKeyToAccount(options.privateKey);
  const transport = http(options.rpcUrl, { batch: true });
  const chain = defineChain({
    id: options.chainId,
    name: "Robinhood Chain",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [options.rpcUrl] } },
  });
  const client = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ account, chain, transport });
  const market = { address: options.jobMarket, abi: jobMarketAbi } as const;
  const registry = { address: options.operatorRegistry, abi: operatorRegistryAbi } as const;
  const verifier = { address: options.epochVerifier, abi: pqEpochVerifierAbi } as const;

  /** Simulates, sends and waits. A call that would revert is not sent. */
  async function send(call: { address: Address; abi: Abi; functionName: string; args: readonly unknown[] }): Promise<Hex> {
    const { request } = await client.simulateContract({ ...call, account });
    // Always the next unused nonce, so a repeat after a lost answer replaces the first transaction instead of following it.
    const nonce = await client.getTransactionCount({ address: account.address, blockTag: "latest" });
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

    job: async (jobId: Hex) => {
      const job = await client.readContract({ ...market, functionName: "getJob", args: [jobId] });
      return { ...job, status: JOB_STATUS[job.status] ?? "none" };
    },
    jobParameters: async () => {
      const [, , , disputeSeconds] = await client.readContract({ ...market, functionName: "parameters" });
      return { disputeSeconds };
    },
    nodeKeys: (operator: Hex, at: number) => client.readContract({ ...registry, functionName: "keysAt", args: [operator, BigInt(at)] }),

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
  };
}

export type Chain = ReturnType<typeof connectChain>;
export type OnchainJob = Awaited<ReturnType<Chain["job"]>>;
export type OnchainKeys = Awaited<ReturnType<Chain["nodeKeys"]>>;
