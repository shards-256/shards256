import Link from "next/link";
import { poolPath } from "@/config/routes";
import { operatorCopy } from "@/content/apps";
import type { OperatorStatus } from "@shards256/types";
import { formatNative } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Panel } from "../Panel";
import { Stats } from "../Stats";
import controls from "../controls.module.css";

const { dashboard } = operatorCopy;

export function OperatorDashboard({ status }: { status: OperatorStatus }) {
  return (
    <div className={controls.stack}>
      <Stats
        items={[
          { label: dashboard.stats.status, value: status.nodeOnline === null ? dashboard.notReported : status.nodeOnline ? dashboard.online : dashboard.offline },
          { label: dashboard.stats.stake, value: formatNative(status.stakeWei) },
          { label: dashboard.stats.earned, value: formatNative(status.earnedWei) },
          { label: dashboard.stats.slashed, value: formatNative(status.slashedWei) },
        ]}
      />

      <Panel
        title={dashboard.keysTitle}
        actions={
          status.poolId && status.stage === "live" ? (
            <Link href={poolPath(status.poolId)} className={cn(controls.button, controls.secondary)}>
              {dashboard.viewPool}
            </Link>
          ) : undefined
        }
      >
        <dl className={controls.pairs}>
          <div className={controls.pair}>
            <dt>{dashboard.keys.mldsa}</dt>
            <dd className={controls.mono}>{status.mldsaKeyHash}</dd>
          </div>
          <div className={controls.pair}>
            <dt>{dashboard.keys.mlkem}</dt>
            <dd className={controls.mono}>{status.mlkemKeyHash}</dd>
          </div>
        </dl>
        <p className={controls.note}>
          <strong>{dashboard.rotate}.</strong> {dashboard.rotateHint}
        </p>
      </Panel>
    </div>
  );
}
