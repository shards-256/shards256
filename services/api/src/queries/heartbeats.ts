import type { Transaction } from "@shards256/db";

const UPTIME_WINDOW = "24 hours";

/**
 * Lateral subquery with `uptime_pct` and `online` of the operator in `operator`. Uptime is the share of the
 * intervals of the last 24 hours with a heartbeat, counted from the node's first one. The current interval
 * is still open, so it does not count. Both are null for a node that has never reported.
 */
export const selectUptime = (sql: Transaction, operator: ReturnType<Transaction>, heartbeatSeconds: number) => sql`
  select least(100, 100.0 * reported / nullif(expected, 0))::float8 as uptime_pct, online
  from (
    select count(*) filter (where interval_start >= from_time and interval_start < current_start) as reported,
      extract(epoch from current_start - from_time) / ${heartbeatSeconds}::integer as expected,
      bool_or(interval_start >= current_start - ${heartbeatSeconds}::integer * interval '1 second') as online
    from (
      select heartbeat.interval_start, bounds.current_start,
        greatest(min(heartbeat.interval_start) over (), bounds.current_start - ${UPTIME_WINDOW}::interval) as from_time
      from node_heartbeats heartbeat
      cross join (
        select date_bin(${heartbeatSeconds}::integer * interval '1 second', now(), timestamptz 'epoch') as current_start
      ) bounds
      where heartbeat.operator = ${operator}
    ) intervals
    group by current_start, from_time
  ) totals`;

export const recordHeartbeat = async (sql: Transaction, operator: string, heartbeatSeconds: number): Promise<void> => {
  await sql`
    insert into node_heartbeats (operator, interval_start)
    values (${operator}, date_bin(${heartbeatSeconds}::integer * interval '1 second', now(), timestamptz 'epoch'))
    on conflict do nothing`;
};
