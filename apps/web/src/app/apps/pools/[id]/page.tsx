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
import { TradePanel } from "@/components/app/pools/TradePanel";
import { poolTemplates } from "@/content/network";
import { indexer } from "@/lib/indexer/client";
import { formatNative, formatNumber, formatPercent, shortAddress } from "@/lib/format";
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
  const columns = poolCopy.epochColumns;

  return (
    <div className={styles.page}>
      {back}
      <PageHeading
        eyebrow={pool.runeTicker}
        title={pool.name}
        lede={templateName(pool.template)}
        actions={
          <Link href={submitJobPath(pool.id)} className={controls.button}>
            {poolCopy.submitJob}
          </Link>
        }
      />

      <div className={controls.columns}>
        <div className={controls.stack}>
          <Stats
            items={[
              { label: poolCopy.stats.price, value: formatNative(pool.priceWei) },
              { label: poolCopy.stats.curve, value: formatPercent(pool.curveProgress, 0) },
              { label: poolCopy.stats.uptime, value: pool.uptimePct === null ? exploreCopy.notReported : formatPercent(pool.uptimePct / 100) },
              { label: poolCopy.stats.revenue, value: pool.epochRevenueWei === null ? exploreCopy.noRevenue : formatNative(pool.epochRevenueWei) },
            ]}
          />

          <Panel title={poolCopy.curveTitle}>
            <CurveChart points={pool.curve} progress={pool.curveProgress} label={poolCopy.curveLabel} />
          </Panel>

          <Panel title={poolCopy.epochsTitle}>
            {pool.epochs.length === 0 ? (
              <p className={controls.note}>{poolCopy.noEpochs}</p>
            ) : (
              <div className={controls.tableScroll}>
                <table className={cn(controls.table, controls.cardTable)}>
                  <thead>
                    <tr>
                      <th scope="col">{columns.epoch}</th>
                      <th scope="col" className={controls.numeric}>{columns.jobs}</th>
                      <th scope="col" className={controls.numeric}>{columns.revenue}</th>
                      <th scope="col">{columns.settlement}</th>
                      <th scope="col">{columns.anchor}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pool.epochs.map((epoch) => (
                      <tr key={epoch.epoch}>
                        <td data-label={columns.epoch}>{formatNumber(epoch.epoch)}</td>
                        <td data-label={columns.jobs} className={controls.numeric}>{formatNumber(epoch.jobs)}</td>
                        <td data-label={columns.revenue} className={controls.numeric}>{formatNative(epoch.revenueWei)}</td>
                        <td data-label={columns.settlement}>
                          <TxLink hash={epoch.settlementTx} chain="robinhood" />
                        </td>
                        <td data-label={columns.anchor}>
                          <TxLink hash={epoch.bitcoinAnchorTx} chain="bitcoin" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <div className={controls.stack}>
          <TradePanel curve={pool.curveAddress} rune={pool.tokenAddress} divisibility={pool.divisibility} ticker={pool.runeTicker} />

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
