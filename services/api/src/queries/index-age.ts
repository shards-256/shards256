import type { Transaction } from "@shards256/db";

/** Seconds since the indexer last stored a block. */
export async function readIndexAge(sql: Transaction): Promise<number> {
  const [row] = await sql<{ age: number }[]>`select extract(epoch from now() - max(updated_at))::float8 as age from indexer_cursors`;
  return Math.max(0, Math.floor(row!.age));
}
