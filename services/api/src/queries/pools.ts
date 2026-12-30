import type { EpochRecord, Hex, JobTemplateId, PoolDetail, PoolHolder, PoolLaunchStatus, PoolSummary, PoolTradePoint } from "@shards256/types";
import { curveOf, priceOf, progressOf } from "../curve.ts";
import type { Transaction } from "@shards256/db";
import { selectUptime } from "./heartbeats.ts";

const EPOCHS_SHOWN = 50;
const TRADES_SHOWN = 300;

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
  rune_id: string | null;
  curve_address: Hex | null;
  token_address: Hex | null;
  etch_stage: "awaiting_funding" | "commit" | "reveal" | "confirmed" | "failed" | null;
  etch_confirmations: number | null;
  etch_commit_tx: string | null;
  etch_reveal_tx: string | null;
  etch_commit_address: string | null;
  etch_required_sats: string | null;
  reserve_wei: string;
  reserve_rune: string;
  epoch_revenue: string | null;
  uptime_pct: number | null;
  description: string | null;
  website_url: string | null;
  x_url: string | null;
  telegram_url: string | null;
  discord_url: string | null;
  has_logo: boolean;
}

/** Lists all non-cancelled pools (including those still etching on Bitcoin), or one activated pool by id. */
const selectPools = (sql: Transaction, heartbeatSeconds: number, poolId: string | null) => sql<PoolRow[]>`
  select pools.id, pools.name, pools.rune_ticker, pools.template, pools.supply, pools.virtual_wei, pools.virtual_rune,
    pools.divisibility, pools.fee_bps, pools.operator, operators.gpu_specs, operators.region,
    coalesce(suspension.suspended, false) as suspended,
    activation.rune_id, activation.curve_address, activation.token_address,
    etch.stage as etch_stage, etch.confirmations as etch_confirmations,
    etch.commit_txid as etch_commit_tx, etch.reveal_txid as etch_reveal_tx,
    etch.commit_address as etch_commit_address, etch.required_sats::text as etch_required_sats,
    meta.description, meta.website_url, meta.x_url, meta.telegram_url, meta.discord_url,
    (meta.logo_data is not null) as has_logo,
    -- Before the first trade the curve holds the whole supply and no WETH.
    coalesce(trade.reserve_wei, 0) as reserve_wei, coalesce(trade.reserve_rune, pools.supply) as reserve_rune,
    revenue.amount as epoch_revenue, uptime.uptime_pct
  from pools
  left join pool_activations activation on activation.pool_id = pools.id
  left join rune_etchings etch on etch.pool_id = pools.id
  left join pool_cancellations cancel on cancel.pool_id = pools.id
  left join pool_metadata meta on meta.pool_id = pools.id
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
  where cancel.pool_id is null
  ${poolId === null ? sql`` : sql`and pools.id = ${poolId}`}
  order by coalesce(activation.block_number, pools.block_number) desc, pools.id`;

const termsOf = (row: PoolRow) => ({
  supply: BigInt(row.supply),
  virtualWei: BigInt(row.virtual_wei),
  virtualRune: BigInt(row.virtual_rune),
  divisibility: row.divisibility,
});

function launchStateOf(row: PoolRow, bitcoinConfirmations: number): { launchStatus: PoolLaunchStatus; launchProgress: number } {
  if (row.rune_id && row.curve_address && row.token_address) return { launchStatus: "live", launchProgress: 100 };
  if (row.etch_stage === "failed") return { launchStatus: "failed", launchProgress: 50 };
  const required = Math.max(1, bitcoinConfirmations);
  const ratio = Math.min(row.etch_confirmations ?? 0, required) / required;
  if (row.etch_stage === "reveal") {
    return { launchStatus: "reveal", launchProgress: Math.min(99, Math.round(67 + 32 * ratio)) };
  }
  if (row.etch_stage === "commit") {
    return { launchStatus: "commit", launchProgress: Math.min(66, Math.round(50 + 16 * ratio)) };
  }
  return { launchStatus: "requested", launchProgress: 50 };
}

function summaryOf(row: PoolRow, bitcoinConfirmations: number): PoolSummary {
  const terms = termsOf(row);
  const reserves = { wei: BigInt(row.reserve_wei), rune: BigInt(row.reserve_rune) };
  const { launchStatus, launchProgress } = launchStateOf(row, bitcoinConfirmations);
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
    launchStatus,
    launchProgress,
    description: row.description,
    websiteUrl: row.website_url,
    xUrl: row.x_url,
    telegramUrl: row.telegram_url,
    discordUrl: row.discord_url,
    hasLogo: row.has_logo,
  };
}

export const listPools = async (sql: Transaction, heartbeatSeconds: number, bitcoinConfirmations = 6): Promise<PoolSummary[]> =>
  (await selectPools(sql, heartbeatSeconds, null)).map((row) => summaryOf(row, bitcoinConfirmations));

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

async function listTrades(sql: Transaction, poolId: string, terms: ReturnType<typeof termsOf>): Promise<PoolTradePoint[]> {
  const rows = await sql<
    {
      tx_hash: Hex;
      trader: Hex;
      side: "buy" | "sell";
      wei_amount: string;
      rune_amount: string;
      reserve_wei: string;
      reserve_rune: string;
      mined_at: Date;
    }[]
  >`
    select trades.tx_hash, trades.trader, trades.side, trades.wei_amount, trades.rune_amount,
      trades.reserve_wei, trades.reserve_rune, chain_blocks.mined_at
    from trades
    join chain_blocks on chain_blocks.number = trades.block_number
    where trades.pool_id = ${poolId}
    order by trades.block_number desc, trades.log_index desc
    limit ${TRADES_SHOWN}`;
  return rows.reverse().map((row) => ({
    txHash: row.tx_hash,
    trader: row.trader,
    time: row.mined_at.toISOString(),
    side: row.side,
    priceWei: priceOf(terms, { wei: BigInt(row.reserve_wei), rune: BigInt(row.reserve_rune) }).toString(),
    weiAmount: row.wei_amount,
    runeAmount: row.rune_amount,
  }));
}

async function listHolders(sql: Transaction, poolId: string): Promise<PoolHolder[]> {
  const rows = await sql<{ address: Hex; balance: string }[]>`
    select holder as address, sum(delta)::text as balance
    from (
      select recipient as holder, amount::numeric as delta from rune_transfers where pool_id = ${poolId}
      union all
      select sender as holder, -amount::numeric as delta from rune_transfers where pool_id = ${poolId}
    ) movements
    group by holder
    having sum(delta) > 0
    order by sum(delta) desc, holder
    limit 50`;
  return rows;
}

export async function readPool(
  sql: Transaction,
  heartbeatSeconds: number,
  poolId: string,
  bitcoinConfirmations = 6,
): Promise<PoolDetail | null> {
  const [row] = await selectPools(sql, heartbeatSeconds, poolId);
  if (!row) return null;
  const [keys] = await sql<{ mldsa_key_hash: Hex; mlkem_key_hash: Hex; mlkem_public_key: Hex | null }[]>`
    select mldsa_key_hash, mlkem_key_hash, public_key as mlkem_public_key
    from node_keys left join node_public_keys on key_hash = mlkem_key_hash
    where operator = ${row.operator}
    order by block_number desc, log_index desc limit 1`;
  if (!keys) throw new Error(`Operator ${row.operator} has no keys, but registration always sets them`);
  const terms = termsOf(row);
  return {
    ...summaryOf(row, bitcoinConfirmations),
    curveAddress: row.curve_address,
    tokenAddress: row.token_address,
    runeId: row.rune_id,
    etchCommitTx: row.etch_commit_tx,
    etchRevealTx: row.etch_reveal_tx,
    etchCommitAddress: row.etch_commit_address,
    etchRequiredSats: row.etch_required_sats,
    divisibility: row.divisibility,
    feeBps: row.fee_bps,
    operator: { address: row.operator, mldsaKeyHash: keys.mldsa_key_hash, mlkemKeyHash: keys.mlkem_key_hash },
    mlkemPublicKey: keys.mlkem_public_key,
    curve: curveOf(terms),
    trades: await listTrades(sql, poolId, terms),
    holders: await listHolders(sql, poolId),
    epochs: await listEpochs(sql, poolId),
  };
}
