import { poolFactoryAbi, runeReserveRegistryAbi } from "@shards256/contracts-sdk";
import type { Hex } from "@shards256/types";
import { createPublicClient, createWalletClient, defineChain, http, type Abi, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const CONFIRMATION_TIMEOUT_MS = 60_000;
/** Order of PoolFactory.Status. */
const POOL_STATUS = ["none", "requested", "active", "cancelled"] as const;

export interface ChainOptions {
  rpcUrl: string;
  chainId: number;
  poolFactory: Address;
  attestorKey: Hex;
  activatorKey: Hex;
}

export interface RuneId {
  block: number;
  transaction: number;
}

export interface Attestation {
  runeKey: Hex;
  sequence: bigint;
  reserve: bigint;
  bitcoinHeight: number;
  bitcoinBlockHash: string;
  proofHash: Hex;
}

/** Direct contract access. What to etch and when to open a pool is decided from these reads, not from the database. */
export async function connectChain({ rpcUrl, chainId, poolFactory, attestorKey, activatorKey }: ChainOptions) {
  const transport = http(rpcUrl, { batch: true });
  const chain = defineChain({
    id: chainId,
    name: "Robinhood Chain",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });
  const client = createPublicClient({ chain, transport });
  const served = await client.getChainId();
  if (served !== chainId) throw new Error(`CHAIN_RPC_URL serves chain ${served}, but CHAIN_ID is ${chainId}`);

  const factory = { address: poolFactory, abi: poolFactoryAbi } as const;
  const [eligibility, reserveRegistry] = await client.readContract({ ...factory, functionName: "contracts" });
  const reserves = { address: reserveRegistry, abi: runeReserveRegistryAbi } as const;
  const eligibilityAbi = [
    { type: "function", name: "isEligible", stateMutability: "view", inputs: [{ name: "operator", type: "address" }], outputs: [{ type: "bool" }] },
  ] as const;

  /** Simulates, sends and waits. A call that would revert is not sent. */
  async function send(key: Hex, call: { address: Address; abi: Abi; functionName: string; args: readonly unknown[] }): Promise<Hex> {
    const account = privateKeyToAccount(key);
    const { request } = await client.simulateContract({ ...call, account });
    // Always the next unused nonce, so a repeat after a lost answer replaces the first transaction instead of following it.
    const nonce = await client.getTransactionCount({ address: account.address, blockTag: "latest" });
    const hash = await createWalletClient({ account, chain, transport }).writeContract({ ...request, nonce });
    const { status } = await client.waitForTransactionReceipt({ hash, timeout: CONFIRMATION_TIMEOUT_MS });
    if (status !== "success") throw new Error(`${call.functionName} reverted in ${hash}`);
    return hash;
  }

  return {
    /** Unix seconds of the newest block. */
    now: async () => Number((await client.getBlock()).timestamp),
    pool: async (poolId: Hex) => {
      const pool = await client.readContract({ ...factory, functionName: "getPool", args: [poolId] });
      return { ...pool, status: POOL_STATUS[pool.status] ?? "none" };
    },
    isEligible: (operator: Hex) =>
      client.readContract({ address: eligibility, abi: eligibilityAbi, functionName: "isEligible", args: [operator] }),
    runeKey: ({ block, transaction }: RuneId) =>
      client.readContract({ ...factory, functionName: "runeKeyOf", args: [BigInt(block), transaction] }),
    checkpoint: async (runeKey: Hex) => {
      const [[reserve, , expiresAt, , proofHash, sequence, invalidated], lifetime] = await Promise.all([
        client.readContract({ ...reserves, functionName: "checkpoints", args: [runeKey] }),
        client.readContract({ ...reserves, functionName: "checkpointLifetime" }),
      ]);
      return { reserve, sequence, invalidated, proofHash, expiresAt: Number(expiresAt), lifetime };
    },
    attest: ({ runeKey, sequence, reserve, bitcoinHeight, bitcoinBlockHash, proofHash }: Attestation) =>
      send(attestorKey, {
        ...reserves,
        functionName: "attest",
        args: [runeKey, sequence, reserve, BigInt(bitcoinHeight), `0x${bitcoinBlockHash}`, proofHash],
      }),
    activatePool: (poolId: Hex, { block, transaction }: RuneId) =>
      send(activatorKey, { ...factory, functionName: "activatePool", args: [poolId, BigInt(block), transaction] }),
    cancelPool: (poolId: Hex, reasonHash: Hex) => send(activatorKey, { ...factory, functionName: "cancelPool", args: [poolId, reasonHash] }),
  };
}

export type Chain = Awaited<ReturnType<typeof connectChain>>;
export type OnchainPool = Awaited<ReturnType<Chain["pool"]>>;
