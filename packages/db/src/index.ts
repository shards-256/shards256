import postgres from "postgres";
import { isLocalHost, type DatabaseEnv } from "@shards256/config";

export { createStore, NotIndexedError, type Store, type Transaction } from "./store.ts";

export type Sql = postgres.Sql;

export interface Database {
  sql: Sql;
  /** Identifier of a table in DATABASE_SCHEMA. Supabase poolers do not keep a session search_path. */
  table: (name: string) => postgres.Helper<string>;
  close: () => Promise<void>;
}

/** Opens a connection pool. Nothing is sent until the first query. */
export function connect({ DATABASE_URL, DATABASE_SCHEMA, DATABASE_CA_CERTIFICATE }: DatabaseEnv): Database {
  const sql = postgres(DATABASE_URL, {
    // Always encrypted, except on this machine. Only the certificate also proves who answers.
    ssl: DATABASE_CA_CERTIFICATE
      ? { ca: DATABASE_CA_CERTIFICATE, rejectUnauthorized: true }
      : isLocalHost(new URL(DATABASE_URL).hostname)
        ? false
        : "require",
    // The Supabase transaction pooler does not support prepared statements.
    prepare: false,
  });
  return {
    sql,
    table: (name) => sql(`${DATABASE_SCHEMA}.${name}`),
    close: () => sql.end({ timeout: 5 }),
  };
}
