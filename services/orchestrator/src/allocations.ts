import type { Transaction } from "@shards256/db";
import type { Hex } from "@shards256/types";
import { zeroAddress } from "viem";

export interface Allocation {
  poolId: Hex;
  holder: Hex;
  /** Everything the holder has earned in the pool so far. */
  cumulativeWei: bigint;
}

export interface Distribution {
  poolId: Hex;
  holderWei: bigint;
  /** Balance multiplied by the seconds it was held during the dispute period. */
  weights: ReadonlyMap<Hex, bigint>;
}

/**
 * Adds up what every holder earned. Distributions must be in chain order. Rounding remainders, and revenue
 * of a period without holders, go to the next distribution of the same pool, so nothing is ever paid twice.
 */
export function accumulate(distributions: readonly Distribution[]): Allocation[] {
  const pools = new Map<Hex, { carry: bigint; earned: Map<Hex, bigint> }>();
  for (const { poolId, holderWei, weights } of distributions) {
    const pool = pools.get(poolId) ?? { carry: 0n, earned: new Map<Hex, bigint>() };
    pools.set(poolId, pool);
    const amount = pool.carry + holderWei;
    const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0n);
    pool.carry = amount;
    if (total === 0n) continue;
    for (const [holder, weight] of weights) {
      const share = (amount * weight) / total;
      pool.earned.set(holder, (pool.earned.get(holder) ?? 0n) + share);
      pool.carry -= share;
    }
  }
  return [...pools].flatMap(([poolId, { earned }]) => [...earned].map(([holder, cumulativeWei]) => ({ poolId, holder, cumulativeWei })));
}

interface WeightRow {
  tx_hash: Hex;
  log_index: number;
  pool_id: Hex;
  holder_wei: string;
  holder: Hex | null;
  weight: string | null;
}

/**
 * Revenue of each released job, with the weight of each holder from the job's settlement to its release.
 * Weighing by time means that buying just before a release earns next to nothing. The curve, the Rune contract
 * and the protocol's own addresses are left out.
 */
async function readDistributions(sql: Transaction, excluded: readonly Hex[]): Promise<Distribution[]> {
  const rows = await sql<WeightRow[]>`
    with periods as (
      select revenue.tx_hash, revenue.log_index, revenue.pool_id, revenue.holder_wei, revenue.block_number,
        settled_block.mined_at as starts_at, released_block.mined_at as ends_at,
        activation.curve_address, activation.token_address
      from revenue_distributions revenue
      join chain_blocks released_block on released_block.number = revenue.block_number
      join job_events settlement on settlement.job_id = revenue.job_id and settlement.kind = 'settled'
      join chain_blocks settled_block on settled_block.number = settlement.block_number
      join pool_activations activation on activation.pool_id = revenue.pool_id
    ), movements as (
      select pool_id, block_number, recipient as holder, amount::numeric as delta from rune_transfers
      union all
      select pool_id, block_number, sender, -amount::numeric from rune_transfers
    ), weights as (
      select periods.tx_hash, periods.log_index, movements.holder,
        sum(delta * extract(epoch from ends_at - greatest(mined_at, starts_at)))::numeric(1000, 0) as weight
      from periods
      join movements on movements.pool_id = periods.pool_id and movements.block_number <= periods.block_number
      join chain_blocks on chain_blocks.number = movements.block_number
      where movements.holder not in (curve_address, token_address) and movements.holder <> all(${excluded as Hex[]}::text[])
      group by periods.tx_hash, periods.log_index, movements.holder
    )
    select periods.tx_hash, periods.log_index, pool_id, holder_wei, holder, weight
    from periods
    left join weights on weights.tx_hash = periods.tx_hash and weights.log_index = periods.log_index and weight > 0
    order by block_number, log_index, holder`;

  const distributions = new Map<string, { poolId: Hex; holderWei: bigint; weights: Map<Hex, bigint> }>();
  for (const row of rows) {
    const key = `${row.tx_hash}:${row.log_index}`;
    const distribution = distributions.get(key) ?? { poolId: row.pool_id, holderWei: BigInt(row.holder_wei), weights: new Map<Hex, bigint>() };
    distributions.set(key, distribution);
    if (row.holder !== null && row.weight !== null) distribution.weights.set(row.holder, BigInt(row.weight));
  }
  return [...distributions.values()];
}

/** Holders that have earned more than the newest valid epoch says, in a fixed order. */
export async function readNewAllocations(sql: Transaction, protocolAddresses: readonly Hex[]): Promise<Allocation[]> {
  const excluded = [zeroAddress, ...protocolAddresses].map((address) => address.toLowerCase() as Hex);
  const earned = accumulate(await readDistributions(sql, excluded));
  const published = await sql<{ pool_id: Hex; holder: Hex; cumulative_wei: string }[]>`
    select pool_id, holder, max(cumulative_wei::numeric) as cumulative_wei
    from holder_allocations allocation
    where not exists (select 1 from epoch_cancellations cancelled where cancelled.epoch = allocation.epoch)
    group by pool_id, holder`;
  const previous = new Map(published.map((row) => [`${row.pool_id}:${row.holder}`, BigInt(row.cumulative_wei)]));
  return earned
    .filter(({ poolId, holder, cumulativeWei }) => cumulativeWei > (previous.get(`${poolId}:${holder}`) ?? 0n))
    .sort((a, b) => (`${a.poolId}${a.holder}` < `${b.poolId}${b.holder}` ? -1 : 1));
}
