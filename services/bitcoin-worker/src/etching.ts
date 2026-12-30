import { sha256Hex } from "@shards256/crypto";
import type { Store } from "@shards256/db";
import type { Hex } from "@shards256/types";
import { stringToBytes } from "viem";
import type { Bitcoin } from "./bitcoin-rpc.ts";
import type { Chain, OnchainPool } from "./chain.ts";
import {
  buildRevealFromFunding,
  prepareCommitTarget,
  type BitcoinNetwork,
  type FeeWallet,
} from "./etch-transactions.ts";
import { WaitError, type RunStep } from "./pool-steps.ts";
import { readSharedTip, type RuneIndexer } from "./rune-indexer.ts";
import { minimumRuneNumber, runeNumber } from "./runestone.ts";

/** Rule of the Runes protocol: a commit counts only after six blocks. */
const COMMIT_MATURITY = 6;
/** Above this price per virtual byte, new etches wait. */
const MAXIMUM_FEE_RATE = 100;
/** The reveal pays the custody address with its output 1. */
const CUSTODY_OUTPUT = 1;

export interface EtchingOptions {
  store: Store;
  chain: Chain;
  bitcoin: Bitcoin;
  indexer: RuneIndexer;
  wallet: FeeWallet;
  custodyScript: Uint8Array;
  network: BitcoinNetwork;
  /** Blocks after which the reveal counts as final. */
  confirmations: number;
  runStep: RunStep;
}

type Stage = "awaiting_funding" | "commit" | "reveal" | "confirmed" | "failed";

interface PoolRow {
  pool_id: Hex;
  stage: Stage | null;
  commit_txid: string | null;
  commit_tx: string | null;
  commit_address: string | null;
  required_sats: string | null;
  commit_vout: number | null;
  commit_sats: string | null;
  reveal_txid: string | null;
  reveal_tx: string | null;
  confirmations: number;
  failure_reason: string | null;
}

/** The etch can never succeed, so the pool request has to be cancelled. The message is public. */
class EtchError extends Error {
  override name = "EtchError";
}

const etchingOf = ({ ticker, terms }: OnchainPool) => ({ name: ticker, supply: terms.supply, divisibility: terms.divisibility });

const saveProgress = (store: Store, poolId: Hex, stage: Stage, confirmations: number): Promise<unknown> =>
  store.write((sql) => sql`update rune_etchings set stage = ${stage}, confirmations = ${confirmations}, updated_at = now() where pool_id = ${poolId}`);

const saveFailure = (store: Store, poolId: Hex, reason: string): Promise<unknown> =>
  store.write(
    (sql) => sql`
      insert into rune_etchings (pool_id, stage, confirmations, failure_reason) values (${poolId}, 'failed', 0, ${reason})
      on conflict (pool_id) do update set stage = 'failed', failure_reason = ${reason}, updated_at = now()`,
  );

async function requireFreeName({ bitcoin, indexer, network }: EtchingOptions, name: string): Promise<void> {
  const { height } = await readSharedTip(bitcoin, indexer);
  if (await indexer.findRune(name)) throw new EtchError(`The Rune ${name} already exists on Bitcoin`);
  if (runeNumber(name) < minimumRuneNumber(height, network)) throw new EtchError(`Rune names as short as ${name} cannot be etched yet`);
}

/** Computes the deterministic P2TR commit address and required sats for the operator to fund from their Bitcoin wallet. */
async function startEtch(options: EtchingOptions, poolId: Hex, pool: OnchainPool): Promise<string> {
  const { store, chain, bitcoin, wallet, custodyScript, network } = options;
  // An etch costs bitcoin, so it waits until the pool could be opened.
  if (!(await chain.isEligible(pool.operator))) throw new WaitError("the operator is not eligible");
  await requireFreeName(options, pool.ticker);
  const feeRate = await bitcoin.feeRate();
  if (feeRate > MAXIMUM_FEE_RATE) throw new WaitError(`Bitcoin fees are ${feeRate} sat/vB`);

  const target = prepareCommitTarget({
    etching: etchingOf(pool),
    wallet,
    custody: custodyScript,
    feeRate,
    network,
  });
  await store.write(
    (sql) => sql`
      insert into rune_etchings ${sql({
        pool_id: poolId,
        stage: "awaiting_funding",
        confirmations: 0,
        commit_address: target.commitAddress,
        required_sats: target.requiredSats.toString(),
      })}`,
  );
  return `awaiting ${target.requiredSats} sats at ${target.commitAddress}`;
}

async function advanceAwaitingFunding(options: EtchingOptions, row: PoolRow, pool: OnchainPool): Promise<string | null> {
  const { store, bitcoin, indexer, wallet, custodyScript, network } = options;
  if (!row.commit_address || !row.required_sats) {
    throw new EtchError("Missing commit funding target for pool");
  }
  const required = BigInt(row.required_sats);
  const utxos = await indexer.coins(row.commit_address);
  for (const utxo of utxos.sort((a, b) => Number(b.sats - a.sats))) {
    if (utxo.sats < required) continue;
    const output = await bitcoin.unspentOutput(utxo.txid, utxo.index);
    if (!output || output.confirmations < 1 || output.sats < required) continue;
    const reveal = buildRevealFromFunding({
      etching: etchingOf(pool),
      custody: custodyScript,
      wallet,
      commit: { txid: utxo.txid, index: utxo.index, sats: output.sats },
      network,
    });
    await bitcoin.requireAcceptable([reveal.revealTx]);
    await store.write(
      (sql) => sql`
        update rune_etchings
        set stage = 'commit',
            commit_txid = ${utxo.txid},
            commit_vout = ${utxo.index},
            commit_sats = ${output.sats.toString()},
            reveal_txid = ${reveal.revealTxid},
            reveal_tx = ${reveal.revealTx},
            confirmations = ${output.confirmations},
            updated_at = now()
        where pool_id = ${row.pool_id}`,
    );
    return `commit ${utxo.txid} funded (${output.sats} sats)`;
  }
  return null;
}

/** Confirmations of a transaction, which is sent first when the node does not know it. That also covers a reorg. */
async function ensureSent(bitcoin: Bitcoin, txid: string, hex: string): Promise<number> {
  const confirmations = await bitcoin.confirmations(txid);
  if (confirmations !== null) return confirmations;
  await bitcoin.send(hex);
  return 0;
}

async function advanceCommit({ store, bitcoin, ...options }: EtchingOptions, row: PoolRow, pool: OnchainPool): Promise<string | null> {
  const commitTxid = row.commit_txid!;
  const revealTxid = row.reveal_txid!;
  const revealTx = row.reveal_tx!;
  const confirmations = row.commit_tx
    ? await ensureSent(bitcoin, commitTxid, row.commit_tx)
    : ((await bitcoin.confirmations(commitTxid)) ?? 0);
  if (confirmations < COMMIT_MATURITY) {
    await saveProgress(store, row.pool_id, "commit", confirmations);
    return confirmations === row.confirmations ? null : `commit has ${confirmations} of ${COMMIT_MATURITY} confirmations`;
  }
  // Someone else may have taken the name since the commit. The reveal could still be ours, when only the last save was lost.
  if ((await bitcoin.confirmations(revealTxid)) === null) await requireFreeName({ store, bitcoin, ...options }, pool.ticker);
  const revealConfirmations = await ensureSent(bitcoin, revealTxid, revealTx);
  await saveProgress(store, row.pool_id, "reveal", revealConfirmations);
  return `reveal ${revealTxid} sent`;
}

async function advanceReveal(options: EtchingOptions, row: PoolRow, pool: OnchainPool): Promise<string | null> {
  const { store, bitcoin, indexer, custodyScript } = options;
  const commitTxid = row.commit_txid!;
  const revealTxid = row.reveal_txid!;
  const revealTx = row.reveal_tx!;
  // After a deep reorg the commit is missing too, and without it the node refuses the reveal.
  if (row.commit_tx) await ensureSent(bitcoin, commitTxid, row.commit_tx);
  const confirmations = await ensureSent(bitcoin, revealTxid, revealTx);
  if (confirmations < options.confirmations) {
    await saveProgress(store, row.pool_id, "reveal", confirmations);
    return confirmations === row.confirmations ? null : `reveal has ${confirmations} of ${options.confirmations} confirmations`;
  }

  const tip = await readSharedTip(bitcoin, indexer);
  const mined = await bitcoin.minedTransaction(revealTxid);
  if (!mined || mined.height > tip.height) throw new Error("the block of the reveal has just changed");
  const { name, supply, divisibility } = etchingOf(pool);
  const rune = await indexer.findRune(name);
  if (!rune) throw new Error(`UniSat does not list the Rune ${name} yet`);
  const runeId = `${mined.height}:${mined.index}`;
  // Both the position from Bitcoin Core and the terms from the indexer have to match what the operator requested.
  if (rune.etching !== revealTxid || rune.runeid !== runeId) throw new EtchError(`The reveal did not create the Rune ${name}`);
  if (rune.premine !== supply || rune.divisibility !== divisibility || rune.mintable || rune.mints !== 0n || rune.burned !== 0n) {
    throw new EtchError(`The Rune ${name} does not have the terms of the pool`);
  }
  const output = await bitcoin.unspentOutput(revealTxid, CUSTODY_OUTPUT);
  if (output?.script !== Buffer.from(custodyScript).toString("hex")) throw new EtchError("The supply is not in the custody address");
  await store.write(
    (sql) => sql`
      update rune_etchings set stage = 'confirmed', confirmations = ${confirmations}, rune_id = ${runeId}, updated_at = now()
      where pool_id = ${row.pool_id}`,
  );
  return `Rune ${name} has id ${runeId}`;
}

async function advancePool(options: EtchingOptions, row: PoolRow): Promise<string | null> {
  const { store, chain } = options;
  const pool = await chain.pool(row.pool_id);
  // Opened or cancelled already, and not indexed yet.
  if (pool.status !== "requested") return null;
  try {
    switch (row.stage) {
      case null:
        return await startEtch(options, row.pool_id, pool);
      case "awaiting_funding":
        return await advanceAwaitingFunding(options, row, pool);
      case "commit":
        return await advanceCommit(options, row, pool);
      case "reveal":
        return await advanceReveal(options, row, pool);
      case "failed":
        return `cancelled in ${await chain.cancelPool(row.pool_id, sha256Hex(stringToBytes(row.failure_reason!)))}`;
      case "confirmed":
        return null;
    }
  } catch (error) {
    if (!(error instanceof EtchError)) throw error;
    await saveFailure(store, row.pool_id, error.message);
    return `failed. ${error.message}`;
  }
}

/** Moves every requested pool one step further. Returns false when a pool has to be tried again. */
export async function advanceEtchings(options: EtchingOptions): Promise<boolean> {
  const rows = await options.store.read(
    (sql) => sql<PoolRow[]>`
      select pools.id as pool_id, stage, commit_txid, commit_tx, commit_address, required_sats::text, commit_vout, commit_sats::text,
        reveal_txid, reveal_tx, confirmations, failure_reason
      from pools left join rune_etchings on rune_etchings.pool_id = pools.id
      where not exists (select 1 from pool_activations where pool_activations.pool_id = pools.id)
        and not exists (select 1 from pool_cancellations where pool_cancellations.pool_id = pools.id)
      order by pools.block_number, pools.id`,
  );
  let succeeded = true;
  for (const row of rows) succeeded = (await options.runStep(row.pool_id, () => advancePool(options, row))) && succeeded;
  return succeeded;
}
