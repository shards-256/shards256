import { describeError } from "@shards256/config";
import type { Store } from "@shards256/db";
import type { Hex } from "@shards256/types";
import type { Chain } from "./chain.ts";
import { receiptBody, type ReceiptBodyRow, type ReceiptDomain } from "./receipt-row.ts";

/** Every job costs a transaction, so the rest waits for the next step. */
const JOBS_PER_STEP = 50;

/** One failed job must not hold back the others. */
async function forEachJob<Row extends { job_id: Hex }>(action: string, rows: readonly Row[], run: (row: Row) => Promise<Hex | null>): Promise<void> {
  for (const row of rows) {
    try {
      const hash = await run(row);
      if (hash) console.log(`[orchestrator] ${action} job ${row.job_id} in ${hash}`);
    } catch (error) {
      console.error(`[orchestrator] could not ${action} job ${row.job_id}, will try again:`, describeError(error));
    }
  }
}

/** Proves the receipts of final epochs to JobMarket. */
export async function settleJobs(store: Store, chain: Chain, domain: ReceiptDomain): Promise<void> {
  const now = await chain.now();
  const rows = await store.read(
    (sql) => sql<(ReceiptBodyRow & { epoch: string; leaf_index: number; leaf_count: number; siblings: Hex[] })[]>`
      select receipts.* from receipts
      join epoch_acceptances accepted on accepted.epoch = receipts.epoch and accepted.final_at <= to_timestamp(${now}::float8)
      where not exists (select 1 from epoch_cancellations cancelled where cancelled.epoch = receipts.epoch)
        and not exists (select 1 from job_events where job_events.job_id = receipts.job_id)
      order by receipts.epoch, leaf_index limit ${JOBS_PER_STEP}`,
  );
  await forEachJob("settle", rows, async (row) => {
    const { status } = await chain.job(row.job_id);
    // Settled already, and not indexed yet.
    if (status !== "open") return null;
    const proof = { leafIndex: row.leaf_index, leafCount: row.leaf_count, siblings: row.siblings };
    return chain.settleJob(receiptBody(row, domain), Number(row.epoch), proof);
  });
}

/** Releases payments after the dispute period, and pays clients back when no valid receipt came in time. */
export async function closeJobs(store: Store, chain: Chain): Promise<void> {
  const [now, { disputeSeconds }] = await Promise.all([chain.now(), chain.jobParameters()]);
  const rows = await store.read(
    (sql) => sql<{ job_id: Hex }[]>`
      select jobs.id as job_id from jobs
      left join lateral (
        select kind, mined_at from job_events join chain_blocks on chain_blocks.number = job_events.block_number
        where job_id = jobs.id order by job_events.block_number desc, log_index desc limit 1
      ) latest on true
      left join receipts on receipts.job_id = jobs.id
      where (latest.kind = 'settled' and latest.mined_at <= to_timestamp(${now - disputeSeconds}::float8))
        or latest.kind in ('disputed', 'dispute_refunded', 'dispute_released')
        -- A valid receipt can still be settled late, so its job is not refunded from here. Anyone else may do that.
        or (latest.kind is null and jobs.refundable_at <= to_timestamp(${now}::float8)
          and (receipts.job_id is null or receipts.rejection is not null))
      order by jobs.block_number, jobs.id limit ${JOBS_PER_STEP}`,
  );
  await forEachJob("close", rows, async ({ job_id: jobId }) => {
    const { status, releasableAt, refundableAt } = await chain.job(jobId);
    if (status === "rejected" || (status === "open" && refundableAt <= now)) return chain.refundJob(jobId);
    if ((status === "settled" || status === "disputed") && releasableAt <= now) return chain.releaseJob(jobId);
    return null;
  });
}
