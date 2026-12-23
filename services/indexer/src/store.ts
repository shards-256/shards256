import type { Database } from "@shards256/db";
import type { Address, Hex } from "viem";
import type { BlockHeader } from "./chain.ts";
import { PROJECTION_TABLES, type PoolContracts, type Projection } from "./projection.ts";

const CURSOR = "chain";
/** Postgres allows 65,535 parameters per statement. The widest table has fewer than 20 columns. */
const ROWS_PER_INSERT = 1_000;

export interface Cursor {
  number: number;
  hash: Hex;
}

export interface Store {
  cursor: () => Promise<Cursor | null>;
  pools: () => Promise<PoolContracts[]>;
  /** Highest stored blocks below `before`, newest first. */
  storedBlocks: (before: number, limit: number) => Promise<Cursor[]>;
  /** Writes the rows and moves the cursor, or does neither. */
  append: (batch: { expected: Cursor | null; next: Cursor; blocks: readonly BlockHeader[]; rows: Projection }) => Promise<void>;
  /** Removes everything above a block and moves the cursor there. Null removes everything. */
  rewind: (batch: { expected: Cursor; to: Cursor | null }) => Promise<void>;
}

export class CursorMovedError extends Error {
  override name = "CursorMovedError";
}

export function createStore({ sql, table }: Database, schema: string): Store {
  /** Runs `write` only if no other indexer has moved the cursor since `expected` was read. */
  const withCursor = async (expected: Cursor | null, write: (transaction: Parameters<Parameters<typeof sql.begin>[1]>[0]) => Promise<void>) => {
    await sql.begin(async (transaction) => {
      await transaction`select pg_advisory_xact_lock(hashtext(${`${schema}.indexer`}))`;
      await transaction`set local search_path to ${transaction(schema)}`;
      const [row] = await transaction<{ block_hash: Hex }[]>`select block_hash from indexer_cursors where name = ${CURSOR}`;
      if ((row?.block_hash ?? null) !== (expected?.hash ?? null)) throw new CursorMovedError("Another indexer moved the cursor");
      await write(transaction);
    });
  };

  return {
    cursor: async () => {
      const [row] = await sql<{ block_number: string; block_hash: Hex }[]>`
        select block_number, block_hash from ${table("indexer_cursors")} where name = ${CURSOR}`;
      return row ? { number: Number(row.block_number), hash: row.block_hash } : null;
    },

    pools: async () => {
      const rows = await sql<{ pool_id: Hex; curve_address: Address; token_address: Address }[]>`
        select pool_id, curve_address, token_address from ${table("pool_activations")}`;
      return rows.map((row) => ({ poolId: row.pool_id, curve: row.curve_address, rune: row.token_address }));
    },

    storedBlocks: async (before, limit) => {
      const rows = await sql<{ number: string; hash: Hex }[]>`
        select number, hash from ${table("chain_blocks")} where number < ${before} order by number desc limit ${limit}`;
      return rows.map((row) => ({ number: Number(row.number), hash: row.hash }));
    },

    append: ({ expected, next, blocks, rows }) =>
      withCursor(expected, async (transaction) => {
        const insert = async (name: string, all: readonly object[]) => {
          for (let start = 0; start < all.length; start += ROWS_PER_INSERT) {
            await transaction`insert into ${transaction(name)} ${transaction(all.slice(start, start + ROWS_PER_INSERT) as Record<string, string>[])}`;
          }
        };
        await insert(
          "chain_blocks",
          blocks.map((block) => ({
            number: block.number,
            hash: block.hash,
            parent_hash: block.parentHash,
            mined_at: new Date(block.timestamp * 1000),
          })),
        );
        for (const name of PROJECTION_TABLES) await insert(name, rows[name]);
        await transaction`
          insert into indexer_cursors (name, block_number, block_hash) values (${CURSOR}, ${next.number}, ${next.hash})
          on conflict (name) do update set block_number = excluded.block_number, block_hash = excluded.block_hash, updated_at = now()`;
      }),

    rewind: ({ expected, to }) =>
      withCursor(expected, async (transaction) => {
        // Every onchain row refers to its block and is deleted with it.
        if (to) {
          await transaction`delete from chain_blocks where number > ${to.number}`;
          await transaction`
            update indexer_cursors set block_number = ${to.number}, block_hash = ${to.hash}, updated_at = now() where name = ${CURSOR}`;
        } else {
          await transaction`delete from chain_blocks`;
          await transaction`delete from indexer_cursors where name = ${CURSOR}`;
        }
      }),
  };
}
