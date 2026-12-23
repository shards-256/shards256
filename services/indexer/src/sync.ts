import type { BlockHeader, ChainReader } from "./chain.ts";
import { findActivatedPools, project, type CoreContracts } from "./projection.ts";
import type { Cursor, Store } from "./store.ts";

const REWIND_PAGE = 50;

export interface SyncOptions {
  chain: ChainReader;
  store: Store;
  contracts: CoreContracts;
  startBlock: number;
  blockRange: number;
  confirmations: number;
}

export type SyncStep =
  /** `behind` counts the blocks left to read. */
  | { kind: "indexed"; block: number; behind: number; events: number }
  | { kind: "rewound"; block: number | null }
  /** The chain changed while it was read. Nothing was written; the next step starts again. */
  | { kind: "retry" }
  | { kind: "idle"; block: number | null };

/** Goes back to the newest stored block that is still part of the chain. */
async function rewind({ chain, store }: SyncOptions, cursor: Cursor): Promise<SyncStep> {
  let before = cursor.number;
  for (;;) {
    const stored = await store.storedBlocks(before, REWIND_PAGE);
    for (const candidate of stored) {
      if ((await chain.block(candidate.number))?.hash === candidate.hash) {
        await store.rewind({ expected: cursor, to: candidate });
        return { kind: "rewound", block: candidate.number };
      }
    }
    if (stored.length < REWIND_PAGE) {
      await store.rewind({ expected: cursor, to: null });
      return { kind: "rewound", block: null };
    }
    before = stored.at(-1)!.number;
  }
}

/** Reads one range of blocks. Call it again at once while `behind` is above zero. */
export async function syncStep(options: SyncOptions): Promise<SyncStep> {
  const { chain, store, contracts, startBlock, blockRange, confirmations } = options;
  const cursor = await store.cursor();
  if (cursor && (await chain.block(cursor.number))?.hash !== cursor.hash) return rewind(options, cursor);

  const latest = (await chain.latestBlock()) - confirmations;
  const from = cursor ? cursor.number + 1 : startBlock;
  if (from > latest) return { kind: "idle", block: cursor?.number ?? null };
  const to = Math.min(latest, from + blockRange - 1);

  const end = await chain.block(to);
  if (!end) return { kind: "retry" };
  const coreLogs = await chain.logs({ from, to, addresses: Object.values(contracts) });
  const pools = [...(await store.pools()), ...findActivatedPools(coreLogs, contracts.poolFactory)];
  const poolAddresses = pools.flatMap(({ curve, rune }) => [curve, rune]);
  const poolLogs = poolAddresses.length ? await chain.logs({ from, to, addresses: poolAddresses }) : [];
  const logs = [...coreLogs, ...poolLogs];

  // The logs, the headers and the end of the range must all belong to one version of the chain.
  const numbers = [...new Set(logs.map((log) => Number(log.blockNumber)))].sort((a, b) => a - b);
  const headers = await Promise.all(numbers.map((number) => chain.block(number)));
  const blocks = headers.filter((header): header is BlockHeader => header !== null);
  const hashes = new Map(blocks.map((block) => [block.number, block.hash]));
  const consistent = logs.every((log) => hashes.get(Number(log.blockNumber)) === log.blockHash);
  if (!consistent || (await chain.block(to))?.hash !== end.hash) return { kind: "retry" };
  if (cursor && (await chain.block(cursor.number))?.hash !== cursor.hash) return { kind: "retry" };

  await store.append({
    expected: cursor,
    next: { number: to, hash: end.hash },
    blocks,
    rows: project(logs, contracts, pools),
  });
  return { kind: "indexed", block: to, behind: latest - to, events: logs.length };
}
