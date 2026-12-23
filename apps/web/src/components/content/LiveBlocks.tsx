"use client";

import type { ProtocolConfig } from "@shards256/types";
import type { ReactNode } from "react";
import { contractAddresses } from "@/config/network";
import { liveStatusCopy, readinessLayers, revenueRoles } from "@/content/transparency";
import { cn } from "@/lib/cn";
import type { Tone } from "@/lib/content/blocks";
import { formatPercent } from "@/lib/format";
import { indexer } from "@/lib/indexer/client";
import { useIndexer } from "@/lib/indexer/useIndexer";

const BASIS_POINTS = 10_000;

interface LiveBlockProps {
  classes: Readonly<Record<string, string>>;
  tones: Readonly<Partial<Record<Tone, string>>>;
}

/** Renders values read from the contracts, or says why there are none. */
function LiveConfig({ classes, tones, children }: LiveBlockProps & { children: (config: ProtocolConfig) => ReactNode }) {
  const deployed = Boolean(contractAddresses.jobMarket);
  const config = useIndexer(["config"], indexer.config, { enabled: deployed });
  if (deployed && config.status === "ok") return children(config.data);

  const message = !deployed ? liveStatusCopy.notDeployed : config.status === "loading" ? liveStatusCopy.loading : liveStatusCopy.unavailable;
  return (
    <p className={cn(classes.text, tones.muted)} role="status">
      {message}
    </p>
  );
}

export function ReadinessBlock(props: LiveBlockProps) {
  const { classes, tones } = props;
  return (
    <LiveConfig {...props}>
      {(config) => (
        <ul className={classes.status}>
          {readinessLayers(config).map((item) => (
            <li key={item.label} className={classes.statusItem}>
              <span className={classes.statusLabel}>{item.label}</span>
              <span className={cn(classes.statusState, tones[item.tone])}>{item.state}</span>
              <span className={classes.statusNote}>{item.note}</span>
            </li>
          ))}
        </ul>
      )}
    </LiveConfig>
  );
}

export function RevenueBlock(props: LiveBlockProps) {
  const { classes, tones } = props;
  return (
    <LiveConfig {...props}>
      {({ revenue }) => (
        <dl className={classes.pairs}>
          {[
            { label: revenueRoles.operator, bps: revenue.operatorBps, tone: tones.accent },
            { label: revenueRoles.holders, bps: revenue.holderBps, tone: tones.default },
            { label: revenueRoles.treasury, bps: revenue.treasuryBps, tone: tones.default },
          ].map((row) => (
            <div key={row.label} className={classes.pair}>
              <dt>{row.label}</dt>
              <dd className={row.tone}>{formatPercent(row.bps / BASIS_POINTS, row.bps % 100 === 0 ? 0 : 2)}</dd>
            </div>
          ))}
        </dl>
      )}
    </LiveConfig>
  );
}
