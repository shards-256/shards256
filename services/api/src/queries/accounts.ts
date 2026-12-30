import type { Hex, OperatorStage, OperatorStatus, Position, SlashCase } from "@shards256/types";
import type { Transaction } from "@shards256/db";
import { selectUptime } from "./heartbeats.ts";

interface PositionRow {
  pool_id: Hex;
  name: string;
  rune_ticker: string;
  divisibility: number;
  balance: string;
  claimed: string;
  epoch: string | null;
  cumulative_wei: string | null;
  leaf_index: number | null;
  leaf_count: number | null;
  siblings: Hex[] | null;
}

const claimOf = ({ epoch, cumulative_wei, leaf_index, leaf_count, siblings }: PositionRow): Position["claim"] =>
  epoch !== null && cumulative_wei !== null && leaf_index !== null && leaf_count !== null && siblings !== null
    ? { epoch: Number(epoch), cumulativeWei: cumulative_wei, proof: { leafIndex: leaf_index, leafCount: leaf_count, siblings } }
    : null;

/** Pools the address holds a Rune of, or has earned from. */
export async function listPositions(sql: Transaction, address: string): Promise<Position[]> {
  const rows = await sql<PositionRow[]>`
    with allocations as (
      -- Only allocations the contract accepts: same root, not cancelled, and past the challenge window.
      select distinct on (allocation.pool_id) allocation.*
      from holder_allocations allocation
      join epochs on epochs.number = allocation.epoch
      join epoch_acceptances acceptance on acceptance.epoch = allocation.epoch
        and acceptance.allocation_root = epochs.allocation_root and acceptance.final_at <= now()
      where allocation.holder = ${address}
        and not exists (select 1 from epoch_cancellations cancelled where cancelled.epoch = allocation.epoch)
      order by allocation.pool_id, allocation.epoch desc
    ), balances as (
      -- The same sum as rune_balances, limited to one holder so that it can use the indexes.
      select pool_id, sum(delta) as amount
      from (
        select pool_id, amount::numeric as delta from rune_transfers where recipient = ${address}
        union all
        select pool_id, -amount::numeric from rune_transfers where sender = ${address}
      ) movements
      group by pool_id having sum(delta) > 0
    )
    select pools.id as pool_id, pools.name, pools.rune_ticker, pools.divisibility,
      coalesce(balances.amount, 0) as balance,
      coalesce((select sum(amount_wei) from claims where holder = ${address} and claims.pool_id = pools.id), 0) as claimed,
      allocations.epoch, allocations.cumulative_wei, allocations.leaf_index, allocations.leaf_count, allocations.siblings
    from pools
    left join balances on balances.pool_id = pools.id
    left join allocations on allocations.pool_id = pools.id
    where balances.pool_id is not null or allocations.pool_id is not null
    order by pools.name, pools.id`;
  return rows.map((row) => {
    const claimable = BigInt(row.cumulative_wei ?? 0) - BigInt(row.claimed);
    return {
      poolId: row.pool_id,
      poolName: row.name,
      runeTicker: row.rune_ticker,
      balance: row.balance,
      divisibility: row.divisibility,
      claimableWei: (claimable > 0n ? claimable : 0n).toString(),
      claim: claimOf(row),
    };
  });
}

interface OperatorRow {
  address: Hex;
  mldsa_key_hash: Hex;
  mlkem_key_hash: Hex;
  suspended: boolean;
  stake: string;
  slashed: string;
  earned: string;
  pool_id: Hex | null;
  active: boolean;
  cancelled: boolean;
  etch_stage: "awaiting_funding" | "commit" | "reveal" | "confirmed" | "failed" | null;
  commit_txid: string | null;
  reveal_txid: string | null;
  commit_address: string | null;
  required_sats: string | null;
  confirmations: number;
  online: boolean | null;
}

function stageOf(row: OperatorRow): OperatorStage {
  if (!row.pool_id) return "registered";
  if (row.active) return "live";
  if (row.cancelled || row.etch_stage === "failed") return "failed";
  return row.etch_stage === "reveal" || row.etch_stage === "confirmed" ? "pool_reveal" : "pool_commit";
}

/** An operator with its newest pool. */
export async function readOperator(sql: Transaction, heartbeatSeconds: number, address: string): Promise<OperatorStatus | null> {
  const [row] = await sql<OperatorRow[]>`
    select operators.address, node_key.mldsa_key_hash, node_key.mlkem_key_hash,
      coalesce(suspension.suspended, false) as suspended,
      stake.held as stake, stake.slashed,
      coalesce((select sum(operator_wei) from revenue_distributions where operator = operators.address), 0) as earned,
      pool.id as pool_id, activation.pool_id is not null as active, cancellation.pool_id is not null as cancelled,
      etching.stage as etch_stage, etching.commit_txid, etching.reveal_txid,
      etching.commit_address, etching.required_sats::text as required_sats,
      coalesce(etching.confirmations, 0) as confirmations,
      uptime.online
    from operators
    join lateral (
      select mldsa_key_hash, mlkem_key_hash from node_keys where operator = operators.address
      order by block_number desc, log_index desc limit 1
    ) node_key on true
    left join lateral (
      select suspended from operator_suspensions where operator = operators.address
      order by block_number desc, log_index desc limit 1
    ) suspension on true
    cross join lateral (
      select coalesce(sum(case kind when 'deposit' then amount_wei::numeric when 'withdrawal_request' then 0 else -amount_wei::numeric end), 0) as held,
        coalesce(sum(amount_wei) filter (where kind = 'slash'), 0) as slashed
      from stake_events where operator = operators.address
    ) stake
    left join lateral (
      select id from pools where operator = operators.address order by block_number desc limit 1
    ) pool on true
    left join pool_activations activation on activation.pool_id = pool.id
    left join pool_cancellations cancellation on cancellation.pool_id = pool.id
    left join rune_etchings etching on etching.pool_id = pool.id
    left join lateral (${selectUptime(sql, sql`operators.address`, heartbeatSeconds)}) uptime on true
    where operators.address = ${address}`;
  if (!row) return null;
  return {
    address: row.address,
    stage: stageOf(row),
    poolId: row.pool_id,
    suspended: row.suspended,
    nodeOnline: row.online,
    mldsaKeyHash: row.mldsa_key_hash,
    mlkemKeyHash: row.mlkem_key_hash,
    stakeWei: row.stake,
    earnedWei: row.earned,
    slashedWei: row.slashed,
    etchCommitTx: row.commit_txid,
    etchRevealTx: row.reveal_txid,
    etchCommitAddress: row.commit_address,
    etchRequiredSats: row.required_sats,
    confirmations: row.confirmations,
  };
}

const MAX_SLASH_CASES = 50;

/** The newest slash cases of an operator, with the evidence it needs to contest them. */
export async function listSlashCases(sql: Transaction, operator: string): Promise<SlashCase[]> {
  const rows = await sql<
    {
      job_id: Hex;
      reason: SlashCase["reason"];
      status: SlashCase["status"];
      case_id: string | null;
      amount_wei: string | null;
      phase_ends_at: Date | null;
      evidence: string;
      evidence_hash: Hex;
    }[]
  >`
    select * from slash_cases where operator = ${operator} order by created_at desc, job_id limit ${MAX_SLASH_CASES}`;
  return rows.map((row) => ({
    jobId: row.job_id,
    reason: row.reason,
    status: row.status,
    caseId: row.case_id,
    amountWei: row.amount_wei,
    phaseEndsAt: row.phase_ends_at?.toISOString() ?? null,
    evidence: row.evidence,
    evidenceHash: row.evidence_hash,
  }));
}
