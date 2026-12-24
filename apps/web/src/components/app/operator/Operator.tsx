"use client";

import type { Address } from "viem";
import { contractAddresses, networkConfig } from "@/config/network";
import { operatorCopy } from "@/content/apps";
import { indexer } from "@/lib/indexer/client";
import { useIndexer } from "@/lib/indexer/useIndexer";
import { ComingSoon } from "../ComingSoon";
import { DataState } from "../DataState";
import { Panel } from "../Panel";
import { WalletGate } from "../WalletGate";
import controls from "../controls.module.css";
import { LaunchTracker, type LaunchStep } from "./LaunchTracker";
import { OperatorDashboard } from "./OperatorDashboard";
import { PoolForm } from "./PoolForm";
import { RegisterForm } from "./RegisterForm";
import { isOpenSlash, SlashCases } from "./SlashCases";
import { StakeForm } from "./StakeForm";
import { useLaunchState, type LaunchState, type OperatorContracts } from "./useLaunchState";

const OPERATOR_POLL_MS = 20_000;

export function Operator() {
  const { operatorRegistry: registry, operatorStaking: staking, poolFactory: factory } = contractAddresses;
  if (!registry || !staking || !factory) return <ComingSoon />;
  return <WalletGate>{(address) => <OperatorView key={address} address={address} contracts={{ registry, staking, factory }} />}</WalletGate>;
}

function completedStep(state: LaunchState): LaunchStep | null {
  if (!state.registered) return null;
  if (state.requestedPool) return "createPool";
  return state.bondedStake >= state.minimumStake ? "stake" : "register";
}

/** The contracts decide which step is next. The API adds the etch, and the numbers of a live node. */
function OperatorView({ address, contracts }: { address: Address; contracts: OperatorContracts }) {
  const launch = useLaunchState(address, contracts);
  const operator = useIndexer(["operator", address], () => indexer.operator(address), { refetchInterval: OPERATOR_POLL_MS });
  const slashes = useIndexer(["slashes", address], () => indexer.slashes(address), { refetchInterval: OPERATOR_POLL_MS });

  if (launch.status !== "ok") return <DataState status={launch.status} />;
  if (operator.status === "loading" || operator.status === "unavailable") return <DataState status={operator.status} />;

  const { state } = launch;
  const record = operator.status === "ok" ? operator.data : null;
  const live = record?.stage === "live" && !state.requestedPool;
  const completed = completedStep(state);

  const step = !state.registered ? (
    <RegisterForm account={address} registry={contracts.registry} approvedKeySet={state.approvedKeySet} />
  ) : !state.active ? (
    <Panel title={operatorCopy.suspended.title}>
      <p className={controls.note}>{operatorCopy.suspended.body}</p>
    </Panel>
  ) : state.bondedStake < state.minimumStake ? (
    <StakeForm key={state.bondedStake.toString()} staking={contracts.staking} account={address} state={state} />
  ) : live || state.requestedPool ? null : (
    <PoolForm factory={contracts.factory} templates={state.templates} />
  );

  // An approval for a registered operator can only be for new keys. On testnet the operator asks for it here.
  const rotation = state.registered && (state.approvedKeySet || (live && networkConfig.selfServiceApproval)) && (
    <RegisterForm account={address} registry={contracts.registry} approvedKeySet={state.approvedKeySet} rotation />
  );

  const cases = slashes.status === "ok" ? slashes.data : [];
  const openCases = cases.filter(isOpenSlash);
  const urgent = openCases.length > 0 && <SlashCases cases={openCases} staking={contracts.staking} />;
  const closed = <SlashCases cases={cases.filter((item) => !isOpenSlash(item))} staking={contracts.staking} />;

  if (live) {
    return (
      <div className={controls.stack}>
        {urgent}
        {step}
        <OperatorDashboard status={record} />
        {rotation}
        {closed}
      </div>
    );
  }
  const left = Boolean(step || rotation || cases.length > 0);
  return (
    <div className={left ? controls.columns : undefined}>
      {left && (
        <div className={controls.stack}>
          {urgent}
          {step}
          {rotation}
          {closed}
        </div>
      )}
      <LaunchTracker completed={completed} record={record} />
    </div>
  );
}
