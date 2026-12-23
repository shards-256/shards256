import type postgres from "postgres";
import type { Sql } from "./index.ts";

export type Transaction = postgres.TransactionSql;

/** Nothing has been read from the chain yet, so "not found" would be a guess. */
export class NotIndexedError extends Error {
  override name = "NotIndexedError";
}

/** One version of the data, so a block that arrives halfway cannot mix two states. */
const READ = "isolation level repeatable read read only";
const WRITE = "isolation level read committed read write";

/** Runs `work` in one transaction. Table names need no schema inside. */
async function transact<Result>(sql: Sql, schema: string, mode: string, work: (sql: Transaction) => Promise<Result>): Promise<Result> {
  const result = await sql.begin(mode, async (transaction) => {
    await transaction`set local search_path to ${transaction(schema)}`;
    const cursors = await transaction`select 1 from indexer_cursors limit 1`;
    if (cursors.length === 0) throw new NotIndexedError("The indexer has not stored a block yet");
    return { value: await work(transaction) };
  });
  return (result as { value: Result }).value;
}

export interface Store {
  read: <Result>(work: (sql: Transaction) => Promise<Result>) => Promise<Result>;
  write: <Result>(work: (sql: Transaction) => Promise<Result>) => Promise<Result>;
}

export const createStore = (sql: Sql, schema: string): Store => ({
  read: (work) => transact(sql, schema, READ, work),
  write: (work) => transact(sql, schema, WRITE, work),
});
