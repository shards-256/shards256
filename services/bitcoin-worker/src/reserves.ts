import { sha256Hex } from "@shards256/crypto";
import type { Store } from "@shards256/db";
import type { Hex } from "@shards256/types";
import { stringToBytes } from "viem";
import { z } from "zod";
import type { Bitcoin } from "./bitcoin-rpc.ts";
import type { Chain, RuneId } from "./chain.ts";
import { WaitError, type RunStep } from "./pool-steps.ts";
import { readSharedTip, type RuneIndexer } from "./rune-indexer.ts";

const REPORT_FORMAT = "shards256-reserve-report";
const REPORT_VERSION = 1;
const reportSchema = z.object({ reserve: z.string(), outputs: z.array(z.object({ outpoint: z.string(), amount: z.string() })) });

type Holding = z.output<typeof reportSchema>["outputs"][number];

export interface ReserveOptions {
  store: Store;
  chain: Chain;
  bitcoin: Bitcoin;
  indexer: RuneIndexer;
  custodyAddress: string;
  custodyScript: Uint8Array;
  /** Blocks after which an output counts as reserve. */
  confirmations: number;
  runStep: RunStep;
}

interface RuneRow {
  pool_id: Hex;
  rune_id: string;
  reveal_txid: string;
  ticker: string;
  active: boolean;
}

function parseRuneId(runeId: string): RuneId {
  const [block, transaction] = runeId.split(":").map(Number);
  return { block: block!, transaction: transaction! };
}

/** True while the output is final, unspent and in custody, according to Bitcoin Core. */
async function isInCustody({ bitcoin, custodyScript, confirmations }: ReserveOptions, txid: string, index: number): Promise<boolean> {
  const output = await bitcoin.unspentOutput(txid, index);
  return output !== null && output.confirmations >= confirmations && output.script === Buffer.from(custodyScript).toString("hex");
}

/** True while every output of the last attestation is still in custody. Needs no request to the indexer. */
async function isUnchanged(options: ReserveOptions, proofHash: Hex, reserve: bigint): Promise<boolean> {
  const [row] = await options.store.read((sql) => sql<{ report: string }[]>`select report from reserve_reports where proof_hash = ${proofHash}`);
  if (!row) return false;
  const report = reportSchema.parse(JSON.parse(row.report));
  if (BigInt(report.reserve) !== reserve) return false;
  for (const { outpoint } of report.outputs) {
    const [txid, index] = outpoint.split(":");
    if (!(await isInCustody(options, txid!, Number(index)))) return false;
  }
  return true;
}

async function attestReserve(options: ReserveOptions, row: RuneRow): Promise<string | null> {
  const { store, chain, bitcoin, indexer, custodyAddress, confirmations } = options;
  const runeId = parseRuneId(row.rune_id);
  const runeKey = await chain.runeKey(runeId);
  const [checkpoint, now] = await Promise.all([chain.checkpoint(runeKey), chain.now()]);
  // The guardian stopped this Rune on purpose, and a new attestation would lift that.
  if (checkpoint.invalidated) throw new WaitError("the guardian invalidated the reserve");
  const fresh = checkpoint.sequence > 0n && checkpoint.expiresAt - now > checkpoint.lifetime / 2;
  if (fresh && (await isUnchanged(options, checkpoint.proofHash, checkpoint.reserve))) return null;

  const tip = await readSharedTip(bitcoin, indexer);
  const mined = await bitcoin.minedTransaction(row.reveal_txid);
  if (mined?.height !== runeId.block || mined.index !== runeId.transaction) throw new Error("the etch is no longer in its Bitcoin block");
  const holdings: Holding[] = [];
  for (const { txid, index, amount } of await indexer.holdings(custodyAddress, row.rune_id)) {
    if (await isInCustody(options, txid, index)) holdings.push({ outpoint: `${txid}:${index}`, amount: amount.toString() });
  }
  holdings.sort((a, b) => a.outpoint.localeCompare(b.outpoint));
  const reserve = holdings.reduce((sum, { amount }) => sum + BigInt(amount), 0n);
  // A block during these reads could have moved a Rune.
  if ((await readSharedTip(bitcoin, indexer)).hash !== tip.hash) throw new Error("a new Bitcoin block arrived");

  const report = JSON.stringify(
    {
      format: REPORT_FORMAT,
      version: REPORT_VERSION,
      rune: row.ticker,
      runeId: row.rune_id,
      custodyAddress,
      bitcoinHeight: tip.height,
      bitcoinBlockHash: tip.hash,
      minimumConfirmations: confirmations,
      outputs: holdings,
      reserve: reserve.toString(),
    },
    null,
    2,
  );
  const proofHash = sha256Hex(stringToBytes(report));
  await store.write((sql) => sql`insert into reserve_reports ${sql({ proof_hash: proofHash, rune_key: runeKey, report })} on conflict do nothing`);
  const hash = await chain.attest({
    runeKey,
    sequence: checkpoint.sequence + 1n,
    reserve,
    bitcoinHeight: tip.height,
    bitcoinBlockHash: tip.hash,
    proofHash,
  });
  return `attested ${reserve} units in ${hash}`;
}

/** Opens a pool whose whole supply is attested. The contract checks that again. */
async function activatePool({ chain }: ReserveOptions, row: RuneRow): Promise<string | null> {
  const pool = await chain.pool(row.pool_id);
  if (pool.status !== "requested") return null;
  const runeId = parseRuneId(row.rune_id);
  const { reserve } = await chain.checkpoint(await chain.runeKey(runeId));
  if (reserve < pool.terms.supply) throw new Error(`only ${reserve} of ${pool.terms.supply} units are in custody`);
  if (!(await chain.isEligible(pool.operator))) throw new WaitError("the operator is not eligible");
  return `opened in ${await chain.activatePool(row.pool_id, runeId)}`;
}

async function updateReserve(options: ReserveOptions, row: RuneRow): Promise<string | null> {
  const attested = await attestReserve(options, row);
  const opened = row.active ? null : await activatePool(options, row);
  return [attested, opened].filter(Boolean).join(", ") || null;
}

/** Keeps the attestation of every etched Rune fresh, because trading stops when it expires, and opens the pools that wait for it. */
export async function updateReserves(options: ReserveOptions): Promise<boolean> {
  const rows = await options.store.read(
    (sql) => sql<RuneRow[]>`
      select rune_etchings.pool_id, rune_etchings.rune_id, reveal_txid, pools.rune_ticker as ticker, activation.pool_id is not null as active
      from rune_etchings
      join pools on pools.id = rune_etchings.pool_id
      left join pool_activations activation on activation.pool_id = rune_etchings.pool_id
      where stage = 'confirmed' and not exists (select 1 from pool_cancellations where pool_cancellations.pool_id = rune_etchings.pool_id)
      order by rune_etchings.updated_at`,
  );
  let succeeded = true;
  for (const row of rows) succeeded = (await options.runStep(row.pool_id, () => updateReserve(options, row))) && succeeded;
  return succeeded;
}
