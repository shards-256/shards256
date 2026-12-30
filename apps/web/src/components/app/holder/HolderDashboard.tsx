"use client";

import Link from "next/link";
import { formatUnits, type Address, type Hex } from "viem";
import { useReadContract } from "wagmi";
import { contractAddresses } from "@/config/network";
import { poolPath, ROUTES } from "@/config/routes";
import { holderCopy } from "@/content/apps";
import { revenueNote } from "@/content/network";
import { revenueSplitterAbi } from "@shards256/contracts-sdk";
import { useContractAction } from "@/lib/contracts/useContractAction";
import { indexer } from "@/lib/indexer/client";
import type { Position } from "@shards256/types";
import { useIndexer } from "@/lib/indexer/useIndexer";
import { formatNative } from "@/lib/format";
import { cn } from "@/lib/cn";
import { AddressIdenticon } from "@/components/wallet/WalletAvatar";
import { DataState } from "../DataState";
import { EmptyState } from "../EmptyState";
import { ActionResult } from "../ActionResult";
import { ExplorerLink } from "../ExplorerLink";
import { Panel } from "../Panel";
import { WalletGate } from "../WalletGate";
import controls from "../controls.module.css";
import styles from "./HolderDashboard.module.css";

const { columns } = holderCopy;

export function HolderDashboard() {
  return <WalletGate>{(address) => <HolderView address={address} />}</WalletGate>;
}

function HolderView({ address }: { address: Address }) {
  const result = useIndexer(["positions", address], () => indexer.positions(address));
  // An address the API has never seen simply has no positions yet.
  const positions = result.status === "not_found" ? ({ status: "ok", data: [] } as const) : result;

  return (
    <div className={controls.columns}>
      <Panel title={holderCopy.positionsTitle} description={revenueNote}>
        {positions.status !== "ok" ? (
          <DataState status={positions.status} />
        ) : positions.data.length === 0 ? (
          <EmptyState
            illustration="empty"
            {...holderCopy.empty}
            action={
              <Link href={ROUTES.apps} className={controls.button}>
                {holderCopy.explore}
              </Link>
            }
          />
        ) : (
          <div className={controls.tableScroll}>
            <table className={cn(controls.table, controls.cardTable)}>
              <thead>
                <tr>
                  <th scope="col">{columns.pool}</th>
                  <th scope="col" className={controls.numeric}>{columns.balance}</th>
                  <th scope="col" className={controls.numeric}>{columns.claimable}</th>
                  <th scope="col" className={controls.numeric}>
                    <span className="sr-only">{holderCopy.claim}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {positions.data.map((position) => (
                  <PositionRow key={position.poolId} position={position} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className={controls.stack}>
        <Panel title={holderCopy.walletTitle}>
          <div className={styles.wallet}>
            <AddressIdenticon address={address} size={36} />
            <p className={styles.address}>{address}</p>
          </div>
          <ExplorerLink address={address} label={holderCopy.viewOnExplorer} />
        </Panel>
        <CreatorFeesPanel address={address} />
      </div>
    </div>
  );
}

function CreatorFeesPanel({ address }: { address: Address }) {
  const splitter = contractAddresses.revenueSplitter;
  const withdraw = useContractAction();
  const { data: balance = 0n } = useReadContract({
    address: splitter,
    abi: revenueSplitterAbi,
    functionName: "operatorBalance",
    args: [address],
    query: { enabled: Boolean(splitter) },
  });

  const claimable = withdraw.state === "success" ? 0n : balance;
  const busy = withdraw.state === "signing" || withdraw.state === "confirming";

  return (
    <Panel title="Creator & operator fees" description="Revenue earned from settled jobs in pools you operate.">
      <div className={controls.stack}>
        <div className={controls.pair}>
          <span className={controls.note}>Claimable balance</span>
          <strong className={controls.mono}>{formatNative(claimable.toString())}</strong>
        </div>
        <button
          type="button"
          className={controls.button}
          disabled={!splitter || claimable === 0n || busy}
          onClick={() => {
            if (!splitter) return;
            withdraw.writeContract({
              address: splitter,
              abi: revenueSplitterAbi,
              functionName: "withdrawOperator",
              args: [address],
            });
          }}
        >
          {busy ? "Claiming..." : "Claim creator fees"}
        </button>
        <ActionResult
          state={withdraw.state}
          hash={withdraw.hash}
          errorMessage={withdraw.errorMessage}
          success="Creator fees claimed to your wallet."
        />
      </div>
    </Panel>
  );
}

function PositionRow({ position }: { position: Position }) {
  const claim = useContractAction();
  const splitter = contractAddresses.revenueSplitter;
  const allocation = BigInt(position.claimableWei) > 0n ? position.claim : null;
  const busy = claim.state === "signing" || claim.state === "confirming";

  return (
    <tr>
      <td>
        <Link href={poolPath(position.poolId)} className={styles.pool}>
          {position.poolName}
        </Link>
        <span className={styles.ticker}>{position.runeTicker}</span>
      </td>
      <td data-label={columns.balance} className={controls.numeric}>{formatUnits(BigInt(position.balance), position.divisibility)}</td>
      <td data-label={columns.claimable} className={controls.numeric}>{claim.state === "success" ? formatNative("0") : formatNative(position.claimableWei)}</td>
      <td data-wide className={controls.numeric}>
        {splitter && allocation && (
          <button
            type="button"
            className={cn(controls.button, controls.secondary)}
            disabled={busy || claim.state === "success"}
            onClick={() =>
              claim.writeContract({
                address: splitter,
                abi: revenueSplitterAbi,
                functionName: "claim",
                args: [
                  BigInt(allocation.epoch),
                  position.poolId as Hex,
                  BigInt(allocation.cumulativeWei),
                  BigInt(allocation.proof.leafIndex),
                  BigInt(allocation.proof.leafCount),
                  allocation.proof.siblings,
                ],
              })
            }
          >
            {busy ? holderCopy.claiming : holderCopy.claim}
          </button>
        )}
        {(claim.state === "error" || claim.state === "rejected") && (
          <p className={cn(controls.hint, controls.error)} role="alert">
            {claim.state === "error" ? holderCopy.claimFailed : holderCopy.claimRejected}
          </p>
        )}
      </td>
    </tr>
  );
}
