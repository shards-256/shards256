"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { poolPath } from "@/config/routes";
import { exploreCopy } from "@/content/apps";
import { poolTemplates } from "@/content/network";
import type { PoolSummary } from "@shards256/types";
import { formatNative, formatPercent } from "@/lib/format";
import { cn } from "@/lib/cn";
import { EmptyState } from "../EmptyState";
import controls from "../controls.module.css";
import styles from "./PoolTable.module.css";

const ALL = "all";
const { columns } = exploreCopy;

export function PoolTable({ pools }: { pools: readonly PoolSummary[] }) {
  const [template, setTemplate] = useState<string>(ALL);
  const [pqOnly, setPqOnly] = useState(false);

  const visible = useMemo(
    () => pools.filter((pool) => (template === ALL || pool.template === template) && (!pqOnly || pool.pqSecured)),
    [pools, template, pqOnly],
  );

  if (pools.length === 0) return <EmptyState illustration="empty" {...exploreCopy.empty} />;

  return (
    <div className={controls.stack}>
      <div className={controls.row}>
        <div className={cn(controls.chips, controls.chipsScroll)} role="group" aria-label={exploreCopy.workloadLabel}>
          {[{ label: ALL, value: exploreCopy.allWorkloads }, ...poolTemplates].map((option) => (
            <button
              key={option.label}
              type="button"
              className={controls.chip}
              aria-pressed={template === option.label}
              onClick={() => setTemplate(option.label)}
            >
              {option.value}
            </button>
          ))}
        </div>
        <button type="button" className={cn(controls.chip, styles.pqToggle)} aria-pressed={pqOnly} onClick={() => setPqOnly(!pqOnly)}>
          {exploreCopy.pqOnly}
        </button>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          illustration="search"
          {...exploreCopy.noMatch}
          action={
            <button
              type="button"
              className={cn(controls.button, controls.secondary)}
              onClick={() => {
                setTemplate(ALL);
                setPqOnly(false);
              }}
            >
              {exploreCopy.clearFilters}
            </button>
          }
        />
      ) : (
        <div className={controls.tableScroll}>
          <table className={cn(controls.table, controls.cardTable)}>
            <thead>
              <tr>
                <th scope="col">{columns.pool}</th>
                <th scope="col">{columns.gpu}</th>
                <th scope="col" className={controls.numeric}>{columns.uptime}</th>
                <th scope="col" className={controls.numeric}>{columns.revenue}</th>
                <th scope="col" className={controls.numeric}>{columns.price}</th>
                <th scope="col" className={controls.numeric}>{columns.curve}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((pool) => (
                <tr key={pool.id} className={styles.row}>
                  <td>
                    <Link href={poolPath(pool.id)} className={styles.poolLink}>
                      <span className={styles.name}>{pool.name}</span>
                      <span className={styles.ticker}>{pool.runeTicker}</span>
                    </Link>
                    {pool.pqSecured && <span className={cn(controls.badge, controls.badgeOk)}>{exploreCopy.pqBadge}</span>}
                  </td>
                  <td data-label={columns.gpu}>{pool.gpuSpecs}</td>
                  <td data-label={columns.uptime} className={controls.numeric}>
                    {pool.uptimePct === null ? exploreCopy.notReported : formatPercent(pool.uptimePct / 100)}
                  </td>
                  <td data-label={columns.revenue} className={controls.numeric}>
                    {pool.epochRevenueWei === null ? exploreCopy.noRevenue : formatNative(pool.epochRevenueWei)}
                  </td>
                  <td data-label={columns.price} className={controls.numeric}>{formatNative(pool.priceWei)}</td>
                  <td data-label={columns.curve} className={controls.numeric}>{formatPercent(pool.curveProgress, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
