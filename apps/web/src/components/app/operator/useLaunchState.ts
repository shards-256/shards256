"use client";

import { operatorRegistryAbi, operatorStakingAbi, poolFactoryAbi } from "@shards256/contracts-sdk";
import { JOB_TEMPLATE_IDS, type JobTemplateId } from "@shards256/types";
import { stringToHex, zeroHash, type Address, type Hex } from "viem";
import { useReadContracts } from "wagmi";

/** Approvals, suspensions and pool changes come from other accounts. */
const REFRESH_MS = 10_000;

export interface OperatorContracts {
  registry: Address;
  staking: Address;
  factory: Address;
}

export interface LaunchState {
  registered: boolean;
  /** Registered and not suspended. */
  active: boolean;
  approvedKeySet: Hex | null;
  bondedStake: bigint;
  minimumStake: bigint;
  unbondingSeconds: number;
  requestedPool: Hex | null;
  templates: readonly JobTemplateId[];
}

const valueOrNull = (hash: Hex): Hex | null => (hash === zeroHash ? null : hash);

export const templateBytes = (template: JobTemplateId): Hex => stringToHex(template, { size: 32 });

/**
 * Where an operator stands, read from the contracts. Each step of the launch is its own transaction, so the operator
 * can close the page and go on later, without waiting for the API to index the last step.
 */
export function useLaunchState(address: Address, { registry, staking, factory }: OperatorContracts) {
  const { data, isError } = useReadContracts({
    allowFailure: false,
    contracts: [
      { address: registry, abi: operatorRegistryAbi, functionName: "keyCount", args: [address] },
      { address: registry, abi: operatorRegistryAbi, functionName: "isActive", args: [address] },
      { address: registry, abi: operatorRegistryAbi, functionName: "approvedKeySet", args: [address] },
      { address: staking, abi: operatorStakingAbi, functionName: "stakes", args: [address] },
      { address: staking, abi: operatorStakingAbi, functionName: "parameters" },
      { address: factory, abi: poolFactoryAbi, functionName: "requestedPool", args: [address] },
    ],
    query: { refetchInterval: REFRESH_MS },
  });
  const enabled = useReadContracts({
    allowFailure: false,
    contracts: JOB_TEMPLATE_IDS.map((id) => ({ address: factory, abi: poolFactoryAbi, functionName: "templateEnabled", args: [templateBytes(id)] }) as const),
  });

  if (!data || !enabled.data) return { status: isError || enabled.isError ? "unavailable" : "loading" } as const;
  const [keyCount, active, approvedKeySet, [bondedStake], [minimumStake, unbondingSeconds], requestedPool] = data;
  const state: LaunchState = {
    registered: keyCount > 0n,
    active,
    approvedKeySet: valueOrNull(approvedKeySet),
    bondedStake,
    minimumStake,
    unbondingSeconds,
    requestedPool: valueOrNull(requestedPool),
    templates: JOB_TEMPLATE_IDS.filter((_, index) => enabled.data[index]),
  };
  return { status: "ok", state } as const;
}
