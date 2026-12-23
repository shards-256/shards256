/** Applies the new files of supabase/migrations, in name order, to DATABASE_SCHEMA. */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { databaseEnvSchema, loadEnv } from "@shards256/config";
import { connect } from "./index.ts";

const MIGRATIONS_DIRECTORY = path.resolve(import.meta.dirname, "../../../supabase/migrations");

const env = loadEnv(databaseEnvSchema, process.env, "database migration");
const { sql, close } = connect(env);

async function readMigrations(): Promise<{ name: string; content: string; checksum: string }[]> {
  const names = (await readdir(MIGRATIONS_DIRECTORY)).filter((name) => name.endsWith(".sql")).sort();
  return Promise.all(
    names.map(async (name) => {
      const content = await readFile(path.join(MIGRATIONS_DIRECTORY, name), "utf8");
      return { name, content, checksum: createHash("sha256").update(content).digest("hex") };
    }),
  );
}

try {
  const migrations = await readMigrations();

  // One transaction: either every new migration is applied, or none.
  const applied = await sql.begin(async (transaction) => {
    await transaction`select pg_advisory_xact_lock(hashtext(${env.DATABASE_SCHEMA}))`;
    await transaction`set local client_min_messages = warning`;
    await transaction`create schema if not exists ${transaction(env.DATABASE_SCHEMA)}`;
    await transaction`set local search_path to ${transaction(env.DATABASE_SCHEMA)}`;
    await transaction`
      create table if not exists schema_migrations (
        name text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      )`;

    const rows = await transaction<{ name: string; checksum: string }[]>`select name, checksum from schema_migrations`;
    const checksums = new Map(rows.map((row) => [row.name, row.checksum]));
    const names: string[] = [];

    for (const { name, content, checksum } of migrations) {
      const previous = checksums.get(name);
      if (previous === checksum) continue;
      if (previous) throw new Error(`${name} changed after it was applied. Add a new migration instead.`);
      await transaction.unsafe(content);
      await transaction`insert into schema_migrations (name, checksum) values (${name}, ${checksum})`;
      names.push(name);
    }
    return names;
  });

  console.log(`[db] ${env.DATABASE_SCHEMA}: ${applied.length ? `applied ${applied.join(", ")}` : "already up to date"}`);
} finally {
  await close();
}
