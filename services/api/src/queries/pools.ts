import type { EpochRecord, Hex, JobTemplateId, PoolDetail, PoolSummary } from "@shards256/types";
import { curveOf, priceOf, progressOf } from "../curve.ts";
import type { Transaction } from "@shards256/db";
import { selectUptime } from "./heartbeats.ts";

const EPOCHS_SHOWN = 50;

interface PoolRow {
  id: Hex;
  name: string;
  rune_ticker: string;
  template: JobTemplateId;
  supply: string;
  virtual_wei: string;
  virtual_rune: string;
  divisibility: number;
  fee_bps: number;
  operator: Hex;
  gpu_specs: string;
  region: string;
  suspended: boolean;
  rune_id: string;
  curve_address: Hex;
  token_address: Hex;
  reserve_wei: string;
  reserve_rune: string;
  epoch_revenue: string | null;
  uptime_pct: number | null;
}

/** Pools with an open curve. A requested pool shows up on its operator's page only. */
const selectPools = (sql: Transaction, heartbeatSeconds: number, poolId: string | null) => sql<PoolRow[]>`
  select pools.id, pools.name, pools.rune_ticker, pools.template, pools.supply, pools.virtual_wei, pools.virtual_rune,
    pools.divisibility, pools.fee_bps, pools.operator, operators.gpu_specs, operators.region,
    coalesce(suspension.suspended, false) as suspended,
    activation.rune_id, activation.curve_address, activation.token_address,
    -- Before the first trade the curve holds the whole supply and no WETH.
    coalesce(trade.reserve_wei, 0) as reserve_wei, coalesce(trade.reserve_rune, pools.supply) as reserve_rune,
    revenue.amount as epoch_revenue, uptime.uptime_pct
  from pools
  join pool_activations activation on activation.pool_id = pools.id
  join operators on operators.address = pools.operator
  left join lateral (
    select suspended from operator_suspensions where operator = pools.operator
    order by block_number desc, log_index desc limit 1
  ) suspension on true
  left join lateral (
    select reserve_wei, reserve_rune from trades where pool_id = pools.id
    order by block_number desc, log_index desc limit 1
  ) trade on true
  left join lateral (
    select sum(operator_wei + holder_wei + treasury_wei) as amount
    from revenue_distributions distribution
    join job_events settlement on settlement.job_id = distribution.job_id and settlement.kind = 'settled'
    where distribution.pool_id = pools.id
    group by settlement.epoch order by settlement.epoch desc limit 1
  ) revenue on true
  left join lateral (${selectUptime(sql, sql`pools.operator`, heartbeatSeconds)}) uptime on true
  ${poolId === null ? sql`` : sql`where pools.id = ${poolId}`}
  order by activation.block_number desc, pools.id`;

const termsOf = (row: PoolRow) => ({
  supply: BigInt(row.supply),
  virtualWei: BigInt(row.virtual_wei),
  virtualRune: BigInt(row.virtual_rune),
  divisibility: row.divisibility,
});

function summaryOf(row: PoolRow): PoolSummary {
  const terms = termsOf(row);
  const reserves = { wei: BigInt(row.reserve_wei), rune: BigInt(row.reserve_rune) };
  return {
    id: row.id,
    name: row.name,
    runeTicker: row.rune_ticker,
    template: row.template,
    gpuSpecs: row.gpu_specs,
    region: row.region,
    pqSecured: !row.suspended,
    uptimePct: row.uptime_pct,
    epochRevenueWei: row.epoch_revenue,
    priceWei: priceOf(terms, reserves).toString(),
    curveProgress: progressOf(terms, reserves),
  };
}

export const listPools = async (sql: Transaction, heartbeatSeconds: number): Promise<PoolSummary[]> =>
  (await selectPools(sql, heartbeatSeconds, null)).map(summaryOf);

async function listEpochs(sql: Transaction, poolId: string): Promise<EpochRecord[]> {
  const rows = await sql<{ epoch: string; jobs: number; revenue: string; accepted_tx: Hex; anchor: string | null }[]>`
    select acceptance.epoch, count(*)::integer as jobs, acceptance.accepted_tx, anchor.txid as anchor,
      coalesce(sum(distribution.operator_wei + distribution.holder_wei + distribution.treasury_wei), 0) as revenue
    from jobs
    join job_events settlement on settlement.job_id = jobs.id and settlement.kind = 'settled'
    join epoch_acceptances acceptance on acceptance.epoch = settlement.epoch
    left join revenue_distributions distribution on distribution.job_id = jobs.id
    left join bitcoin_anchors anchor on anchor.epoch = acceptance.epoch and anchor.block_height is not null
    where jobs.pool_id = ${poolId}
    group by acceptance.epoch, anchor.txid
    order by acceptance.epoch desc limit ${EPOCHS_SHOWN}`;
  return rows.map((row) => ({
    epoch: Number(row.epoch),
    jobs: row.jobs,
    revenueWei: row.revenue,
    settlementTx: row.accepted_tx,
    bitcoinAnchorTx: row.anchor,
  }));
}

export async function readPool(sql: Transaction, heartbeatSeconds: number, poolId: string): Promise<PoolDetail | null> {
  const [row] = await selectPools(sql, heartbeatSeconds, poolId);
  if (!row) return null;
  const [keys] = await sql<{ mldsa_key_hash: Hex; mlkem_key_hash: Hex; mlkem_public_key: Hex | null }[]>`
    select mldsa_key_hash, mlkem_key_hash, public_key as mlkem_public_key
    from node_keys left join node_public_keys on key_hash = mlkem_key_hash
    where operator = ${row.operator}
    order by block_number desc, log_index desc limit 1`;
  if (!keys) throw new Error(`Operator ${row.operator} has no keys, but registration always sets them`);
  return {
    ...summaryOf(row),
    curveAddress: row.curve_address,
    tokenAddress: row.token_address,
    runeId: row.rune_id,
    divisibility: row.divisibility,
    feeBps: row.fee_bps,
    operator: { address: row.operator, mldsaKeyHash: keys.mldsa_key_hash, mlkemKeyHash: keys.mlkem_key_hash },
    mlkemPublicKey: keys.mlkem_public_key,
    curve: curveOf(termsOf(row)),
    epochs: await listEpochs(sql, poolId),
  };
}
