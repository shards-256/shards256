import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { submitJobPath, ROUTES } from "@/config/routes";
import { exploreCopy, poolCopy } from "@/content/apps";
import { DataState } from "@/components/app/DataState";
import { ExplorerLink } from "@/components/app/ExplorerLink";
import { PageHeading } from "@/components/app/PageHeading";
import { Panel } from "@/components/app/Panel";
import { Stats } from "@/components/app/Stats";
import { TxLink } from "@/components/app/TxLink";
import { CurveChart } from "@/components/app/pools/CurveChart";
import { PoolActivity } from "@/components/app/pools/PoolActivity";
import { PriceChart } from "@/components/app/pools/PriceChart";
import { TradePanel } from "@/components/app/pools/TradePanel";
import { poolTemplates } from "@/content/network";
import { indexer } from "@/lib/indexer/client";
import { formatCurveProgress, formatNative, formatPercent, shortAddress } from "@/lib/format";
import { poolLogoUrl } from "@/lib/pool-metadata";
import { cn } from "@/lib/cn";
import controls from "@/components/app/controls.module.css";
import { isBytes32 } from "@/lib/validation";
import styles from "./page.module.css";

const templateName = (id: string) => poolTemplates.find((template) => template.label === id)?.value ?? id;

export async function generateMetadata({ params }: PageProps<"/apps/pools/[id]">): Promise<Metadata> {
  await connection();
  const { id } = await params;
  if (!isBytes32(id)) return { title: poolCopy.back };
  const pool = await indexer.pool(id);
  return { title: pool.status === "ok" ? `${pool.data.name} (${pool.data.runeTicker})` : poolCopy.back };
}

export default async function PoolPage({ params }: PageProps<"/apps/pools/[id]">) {
  await connection();
  const { id } = await params;
  if (!isBytes32(id)) notFound();
  const result = await indexer.pool(id);
  if (result.status === "not_found") notFound();

  const back = (
    <Link href={ROUTES.apps} className={styles.back}>
      {poolCopy.back}
    </Link>
  );

  if (result.status === "unavailable") {
    return (
      <div className={styles.page}>
        {back}
        <DataState status="unavailable" />
      </div>
    );
  }

  const pool = result.data;
  const live = !pool.launchStatus || pool.launchStatus === "live";
  const launchPercent = pool.launchProgress ?? (live ? 100 : 50);
  const launchLabel =
    pool.launchStatus === "commit"
      ? "Etching commit on Bitcoin"
      : pool.launchStatus === "reveal"
        ? "Etching reveal on Bitcoin"
        : pool.launchStatus === "failed"
          ? "Launch paused"
          : "Requested — waiting for Bitcoin etch";
  const supply = pool.curve[pool.curve.length - 1]?.supply.toString() ?? "0";
  const links = [
    pool.websiteUrl ? { label: "Website", href: pool.websiteUrl } : null,
    pool.xUrl ? { label: "X", href: pool.xUrl } : null,
    pool.telegramUrl ? { label: "Telegram", href: pool.telegramUrl } : null,
    pool.discordUrl ? { label: "Discord", href: pool.discordUrl } : null,
  ].filter((item): item is { label: string; href: string } => item !== null);

  return (
    <div className={styles.page}>
      {back}
      <PageHeading
        eyebrow={pool.runeTicker}
        title={pool.name}
        lede={templateName(pool.template)}
        actions={
          live ? (
            <Link href={submitJobPath(pool.id)} className={controls.button}>
              {poolCopy.submitJob}
            </Link>
          ) : (
            <span className={controls.badge}>
              {launchLabel} · {launchPercent}%
            </span>
          )
        }
      />

      {(pool.hasLogo || pool.description || links.length > 0) && (
        <Panel title="About pool">
          <div className={controls.stack}>
            <div className={styles.poolProfile}>
              {pool.hasLogo && <img src={poolLogoUrl(pool.id)} alt={`${pool.name} logo`} className={styles.poolLogo} />}
              {pool.description && <p className={controls.note}>{pool.description}</p>}
            </div>
            {links.length > 0 && (
              <div className={styles.socialLinks}>
                {links.map((item) => (
                  <a key={item.label} href={item.href} target="_blank" rel="noopener noreferrer" className={cn(controls.button, controls.secondary)}>
                    {item.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        </Panel>
      )}

      <div className={controls.columns}>
        <div className={controls.stack}>
          <Stats
            items={[
              { label: poolCopy.stats.price, value: live ? formatNative(pool.priceWei) : "Pending" },
              { label: poolCopy.stats.curve, value: live ? formatCurveProgress(pool.curveProgress) : "—" },
              { label: poolCopy.stats.uptime, value: pool.uptimePct === null ? exploreCopy.notReported : formatPercent(pool.uptimePct / 100) },
              { label: poolCopy.stats.revenue, value: pool.epochRevenueWei === null ? exploreCopy.noRevenue : formatNative(pool.epochRevenueWei) },
            ]}
          />

          <Panel title="Price chart">
            <PriceChart trades={pool.trades ?? []} initialPriceWei={pool.priceWei} ticker={pool.runeTicker} live={live} />
          </Panel>

          <Panel title={poolCopy.curveTitle}>
            <CurveChart points={pool.curve} progress={pool.curveProgress} label={poolCopy.curveLabel} />
          </Panel>

          <Panel title="Activity">
            <PoolActivity
              trades={pool.trades ?? []}
              holders={pool.holders ?? []}
              epochs={pool.epochs}
              divisibility={pool.divisibility}
              ticker={pool.runeTicker}
              supply={supply}
            />
          </Panel>
        </div>

        <div className={controls.stack}>
          {live && pool.curveAddress && pool.tokenAddress ? (
            <TradePanel curve={pool.curveAddress} rune={pool.tokenAddress} divisibility={pool.divisibility} ticker={pool.runeTicker} />
          ) : (
            <Panel title="Launch progress" description="Trading and job submissions open automatically once the Bitcoin Rune etch completes.">
              <div className={controls.stack}>
                <p className={controls.note}>
                  {launchLabel} ({launchPercent}%)
                </p>
                <div className={styles.launchTrack} role="progressbar" aria-valuenow={launchPercent} aria-valuemin={0} aria-valuemax={100}>
                  <div className={styles.launchFill} style={{ width: `${launchPercent}%` }} />
                </div>
                {(pool.etchCommitTx || pool.etchRevealTx) && (
                  <dl className={controls.pairs}>
                    {pool.etchCommitTx && (
                      <div className={controls.pair}>
                        <dt>Etch commit</dt>
                        <dd>
                          <TxLink hash={pool.etchCommitTx} chain="bitcoin" />
                        </dd>
                      </div>
                    )}
                    {pool.etchRevealTx && (
                      <div className={controls.pair}>
                        <dt>Etch reveal</dt>
                        <dd>
                          <TxLink hash={pool.etchRevealTx} chain="bitcoin" />
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
              </div>
            </Panel>
          )}

          <Panel
            title={poolCopy.operatorTitle}
            actions={pool.pqSecured ? <span className={cn(controls.badge, controls.badgeOk)}>{exploreCopy.pqBadge}</span> : undefined}
          >
            <dl className={controls.pairs}>
              <div className={controls.pair}>
                <dt>{poolCopy.operatorRows.address}</dt>
                <dd className={controls.mono}>{shortAddress(pool.operator.address)}</dd>
              </div>
              <div className={controls.pair}>
                <dt>{poolCopy.operatorRows.gpu}</dt>
                <dd>{pool.gpuSpecs}</dd>
              </div>
              <div className={controls.pair}>
                <dt>{poolCopy.operatorRows.region}</dt>
                <dd>{pool.region}</dd>
              </div>
              <div className={controls.pair}>
                <dt>{poolCopy.operatorRows.mldsa}</dt>
                <dd className={controls.mono}>{pool.operator.mldsaKeyHash}</dd>
              </div>
              <div className={controls.pair}>
                <dt>{poolCopy.operatorRows.mlkem}</dt>
                <dd className={controls.mono}>{pool.operator.mlkemKeyHash}</dd>
              </div>
            </dl>
            <ExplorerLink address={pool.operator.address} label={poolCopy.operatorRows.explorer} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
