"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { poolPath } from "@/config/routes";
import { exploreCopy } from "@/content/apps";
import { poolTemplates } from "@/content/network";
import type { PoolSummary } from "@shards256/types";
import { formatCurveProgress, formatNative, formatPercent } from "@/lib/format";
import { poolLogoUrl } from "@/lib/pool-metadata";
import { cn } from "@/lib/cn";
import { EmptyState } from "../EmptyState";
import controls from "../controls.module.css";
import styles from "./PoolTable.module.css";

const ALL = "all";
const { columns } = exploreCopy;

const LAUNCH_LABEL = {
  requested: "Requested",
  commit: "Etch commit",
  reveal: "Etch reveal",
  failed: "Launch paused",
} as const;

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
        <div className={styles.cardGrid}>
          {visible.map((pool) => {
            const live = !pool.launchStatus || pool.launchStatus === "live";
            const statusLabel = pool.launchStatus && pool.launchStatus !== "live" ? LAUNCH_LABEL[pool.launchStatus] : "Live";
            const btcPercent = live ? 100 : Math.min(100, Math.max(0, pool.launchProgress ?? 50));
            const bondingBarPercent = live && pool.curveProgress > 0 ? Math.max(1.5, Math.min(100, pool.curveProgress * 100)) : 0;
            const bondingLabel = live ? formatCurveProgress(pool.curveProgress) : "0%";

            return (
              <Link key={pool.id} href={poolPath(pool.id)} className={cn(styles.card, styles.cardClickable)}>
                <div className={styles.cardHeader}>
                  <div className={styles.poolIdentity}>
                    {pool.hasLogo ? (
                      <img src={poolLogoUrl(pool.id)} alt="" className={styles.avatar} />
                    ) : (
                      <span className={styles.avatarFallback} aria-hidden="true">
                        {pool.runeTicker.slice(0, 2)}
                      </span>
                    )}
                    <div className={styles.poolLink}>
                      <span className={styles.name}>{pool.name}</span>
                      <span className={styles.ticker}>{pool.runeTicker}</span>
                    </div>
                  </div>
                  {live && pool.pqSecured && <span className={cn(controls.badge, controls.badgeOk)}>{exploreCopy.pqBadge}</span>}
                  {!live && (
                    <span className={controls.badge}>
                      {statusLabel} · {btcPercent}%
                    </span>
                  )}
                </div>

                {pool.description && <p className={styles.cardDesc}>{pool.description}</p>}

                <div className={styles.progressSection}>
                  <div className={styles.progressRow}>
                    <div className={styles.progressMeta}>
                      <span>Bitcoin etch ({statusLabel})</span>
                      <span className={styles.progressValue}>{btcPercent}%</span>
                    </div>
                    <div className={styles.progressTrack} aria-label={`Bitcoin etch ${btcPercent}%`}>
                      <div className={styles.progressFillBtc} style={{ width: `${btcPercent}%` }} />
                    </div>
                  </div>

                  <div className={styles.progressRow}>
                    <div className={styles.progressMeta}>
                      <span>Bonding curve</span>
                      <span className={styles.progressValue}>{bondingLabel}</span>
                    </div>
                    <div className={styles.progressTrack} aria-label={`Bonding curve ${bondingLabel}`}>
                      <div className={styles.progressFillCurve} style={{ width: `${bondingBarPercent}%` }} />
                    </div>
                  </div>
                </div>

                <dl className={styles.cardStats}>
                  <div className={styles.cardStat}>
                    <dt>{columns.gpu}</dt>
                    <dd>{pool.gpuSpecs}</dd>
                  </div>
                  <div className={styles.cardStat}>
                    <dt>{columns.uptime}</dt>
                    <dd>{pool.uptimePct === null ? exploreCopy.notReported : formatPercent(pool.uptimePct / 100)}</dd>
                  </div>
                  <div className={styles.cardStat}>
                    <dt>{columns.price}</dt>
                    <dd>{live ? formatNative(pool.priceWei) : "Pending"}</dd>
                  </div>
                  <div className={styles.cardStat}>
                    <dt>{columns.revenue}</dt>
                    <dd>{pool.epochRevenueWei === null ? exploreCopy.noRevenue : formatNative(pool.epochRevenueWei)}</dd>
                  </div>
                </dl>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
