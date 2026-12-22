"use client";

import { useState } from "react";
import type { Address } from "viem";
import { contractAddresses } from "@/config/network";
import { indexer } from "@/lib/indexer/client";
import { useIndexer } from "@/lib/indexer/useIndexer";
import { DataState } from "../DataState";
import { ComingSoon } from "../ComingSoon";
import { WalletGate } from "../WalletGate";
import controls from "../controls.module.css";
import { LaunchTracker } from "./LaunchTracker";
import { OperatorDashboard } from "./OperatorDashboard";
import { RegisterForm, type RegistrationProgress } from "./RegisterForm";

const OPERATOR_POLL_MS = 20_000;

export function Operator() {
  if (!contractAddresses.operatorRegistry || !contractAddresses.poolFactory) {
    return <ComingSoon />;
  }
  return <WalletGate>{(address) => <OperatorView address={address} />}</WalletGate>;
}

/** New operators see the launch form; launching operators see progress; live operators see their node. */
function OperatorView({ address }: { address: Address }) {
  const [wallet, setWallet] = useState<RegistrationProgress | null>(null);
  const status = useIndexer(["operator", address], () => indexer.operator(address), { refetchInterval: OPERATOR_POLL_MS });

  if (status.status === "loading" || status.status === "unavailable") return <DataState status={status.status} />;

  if (status.status === "ok" && status.data.stage === "live") return <OperatorDashboard status={status.data} />;

  const record = status.status === "ok" ? status.data : null;
  // The form owns both launch transactions, so it stays mounted until the indexer sees the operator.
  const started = Boolean(record) || (wallet !== null && wallet.register !== "idle");

  return (
    <div className={started ? controls.columns : undefined}>
      {!record && <RegisterForm onProgress={setWallet} />}
      {started && <LaunchTracker status={record} wallet={wallet} />}
    </div>
  );
}
