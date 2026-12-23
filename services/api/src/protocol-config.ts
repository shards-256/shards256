import {
  jobMarketAbi,
  operatorStakingAbi,
  poolFactoryAbi,
  pqEpochVerifierAbi,
  revenueSplitterAbi,
} from "@shards256/contracts-sdk";
import { JOB_TEMPLATE_IDS, type ProtocolConfig } from "@shards256/types";
import { createPublicClient, http, stringToHex } from "viem";

/** The values change by governance only, so a short cache is enough to protect the RPC. */
const CACHE_MS = 30_000;

export type ChainConfig = Omit<ProtocolConfig, "bitcoin" | "maxUploadBytes">;

interface ProtocolConfigOptions {
  rpcUrl: string;
  chainId: number;
  contracts: ProtocolConfig["contracts"];
}

/** Reads every parameter at one block. Throws when the chain cannot be read: there are no built-in values. */
async function readChainConfig({ rpcUrl, chainId, contracts }: ProtocolConfigOptions): Promise<ChainConfig> {
  const client = createPublicClient({ transport: http(rpcUrl, { batch: true }) });
  const [actualChainId, blockNumber] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
  if (actualChainId !== chainId) throw new Error(`CHAIN_RPC_URL serves chain ${actualChainId}, but CHAIN_ID is ${chainId}`);

  const market = { address: contracts.jobMarket, abi: jobMarketAbi, blockNumber } as const;
  const verifier = { address: contracts.epochVerifier, abi: pqEpochVerifierAbi, blockNumber } as const;
  const factory = { address: contracts.poolFactory, abi: poolFactoryAbi, blockNumber } as const;
  const [jobs, jobsPaused, staking, shares, nextEpoch, challengeSeconds, epochsPaused, terms, enabled] = await Promise.all([
    client.readContract({ ...market, functionName: "parameters" }),
    client.readContract({ ...market, functionName: "paused" }),
    client.readContract({ address: contracts.operatorStaking, abi: operatorStakingAbi, blockNumber, functionName: "parameters" }),
    client.readContract({ address: contracts.revenueSplitter, abi: revenueSplitterAbi, blockNumber, functionName: "shares" }),
    client.readContract({ ...verifier, functionName: "nextEpoch" }),
    client.readContract({ ...verifier, functionName: "challengePeriod" }),
    client.readContract({ ...verifier, functionName: "paused" }),
    client.readContract({ ...factory, functionName: "terms" }),
    Promise.all(
      JOB_TEMPLATE_IDS.map((id) => client.readContract({ ...factory, functionName: "templateEnabled", args: [stringToHex(id, { size: 32 })] })),
    ),
  ]);

  const [minimumPayment, executionSeconds, settlementSeconds, disputeSeconds, resolutionSeconds] = jobs;
  const [minimumStake, unbondingSeconds] = staking;
  const [operatorBps, holderBps, treasuryBps] = shares;
  const [supply, , , , , feeBps, divisibility] = terms;
  return {
    chainId,
    block: Number(blockNumber),
    contracts,
    jobsPaused,
    epochsPaused,
    revenue: { operatorBps, holderBps, treasuryBps },
    jobs: { minimumPaymentWei: minimumPayment.toString(), executionSeconds, settlementSeconds, disputeSeconds, resolutionSeconds },
    staking: { minimumWei: minimumStake.toString(), unbondingSeconds },
    epochs: { accepted: Number(nextEpoch), challengeSeconds },
    pools: { feeBps, divisibility, supply: supply.toString(), templates: JOB_TEMPLATE_IDS.filter((_, index) => enabled[index]) },
  };
}

export function createConfigReader(options: ProtocolConfigOptions): () => Promise<ChainConfig> {
  let cached: { value: Promise<ChainConfig>; expiresAt: number } | null = null;
  return () => {
    if (!cached || Date.now() >= cached.expiresAt) {
      const value = readChainConfig(options);
      cached = { value, expiresAt: Date.now() + CACHE_MS };
      // A failure is not kept, so the next request tries again.
      value.catch(() => {
        if (cached?.value === value) cached = null;
      });
    }
    return cached.value;
  };
}
