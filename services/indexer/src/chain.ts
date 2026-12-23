import { createPublicClient, http, type Address, type Hex, type PublicClient } from "viem";
import type { MinedLog } from "./projection.ts";

export interface BlockHeader {
  number: number;
  hash: Hex;
  parentHash: Hex;
  timestamp: number;
}

/** The reads the indexer needs. The chain can change between two calls; `sync.ts` checks for that. */
export interface ChainReader {
  chainId: () => Promise<number>;
  latestBlock: () => Promise<number>;
  /** Null when the chain is shorter than that, as after a reorg. */
  block: (number: number) => Promise<BlockHeader | null>;
  logs: (range: { from: number; to: number; addresses: readonly Address[] }) => Promise<MinedLog[]>;
}

export function connectChain(rpcUrl: string): ChainReader {
  const client: PublicClient = createPublicClient({ transport: http(rpcUrl, { batch: true }) });
  return {
    chainId: () => client.getChainId(),
    latestBlock: async () => Number(await client.getBlockNumber({ cacheTime: 0 })),
    block: async (number) => {
      try {
        const { hash, parentHash, timestamp } = await client.getBlock({ blockNumber: BigInt(number) });
        return { number, hash, parentHash, timestamp: Number(timestamp) };
      } catch (error) {
        if (error instanceof Error && error.name === "BlockNotFoundError") return null;
        throw error;
      }
    },
    logs: ({ from, to, addresses }) =>
      client.getLogs({ address: [...addresses], fromBlock: BigInt(from), toBlock: BigInt(to) }),
  };
}
