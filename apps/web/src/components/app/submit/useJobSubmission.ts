"use client";

import { hashManifest, matchesRegisteredKey, sealPayload } from "@shards256/crypto";
import type { JobTemplateId, PayloadManifest } from "@shards256/types";
import { useState } from "react";
import { parseEventLogs, stringToHex, type Address, type Hex } from "viem";
import { contractAddresses, networkConfig } from "@/config/network";
import { jobMarketAbi } from "@shards256/contracts-sdk";
import { useContractAction } from "@/lib/contracts/useContractAction";
import { indexer } from "@/lib/indexer/client";

/** Client-side phases before the job reaches the network. After escrow, the indexer reports progress. */
export type SubmitPhase = "idle" | "verifying" | "encrypting" | "uploading" | "escrow" | "submitted" | "error";
export type SubmitError = "noKey" | "keyMismatch" | "encrypt" | "upload" | "rejected" | "failed";

interface SubmitInput {
  poolId: Hex;
  template: JobTemplateId;
  client: Address;
  resultPublicKey: Hex;
  file: File;
  paymentWei: bigint;
}

const BYTES32 = 32;

/** The API serves the key, so a malformed one is treated like a mismatch. */
function isRegisteredKey(publicKey: Hex, registeredHash: Hex): boolean {
  try {
    return matchesRegisteredKey(publicKey, registeredHash);
  } catch {
    return false;
  }
}

export function useJobSubmission() {
  const [phase, setPhase] = useState<SubmitPhase>("idle");
  const [error, setError] = useState<SubmitError | null>(null);
  const action = useContractAction();

  const fail = (reason: SubmitError) => {
    setError(reason);
    setPhase("error");
  };

  const submit = async ({ poolId, template, client, resultPublicKey, file, paymentWei }: SubmitInput) => {
    const jobMarket = contractAddresses.jobMarket;
    if (!jobMarket) return;
    setError(null);

    // 1. Fetch the node's key and check it against the hash registered on-chain.
    setPhase("verifying");
    const pool = await indexer.pool(poolId);
    if (pool.status !== "ok" || !pool.data.mlkemPublicKey) return fail("noKey");
    const { mlkemPublicKey } = pool.data;
    if (!isRegisteredKey(mlkemPublicKey, pool.data.operator.mlkemKeyHash)) return fail("keyMismatch");

    // 2. Encrypt in the browser, bound to this chain, contract, pool, client and result key.
    setPhase("encrypting");
    const parts: Blob[] = [];
    let manifest: PayloadManifest;
    try {
      manifest = await sealPayload({
        source: file,
        recipientPublicKey: mlkemPublicKey,
        binding: { purpose: "input", chainId: networkConfig.chain.id, jobMarket, poolId, template, client, resultPublicKey },
        write: (chunk) => void parts.push(new Blob([chunk])),
      });
    } catch {
      return fail("encrypt");
    }

    // 3. Upload ciphertext only.
    setPhase("uploading");
    const upload = await indexer.uploadPayload(new Blob(parts), manifest);
    if (upload.status !== "ok") return fail("upload");

    // 4. submitJob() with payment into escrow. The recorded hash covers the whole manifest.
    setPhase("escrow");
    action.writeContract({
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "submitJob",
      args: [poolId, stringToHex(template, { size: BYTES32 }), hashManifest(manifest), upload.data.uri],
      value: paymentWei,
    });
  };

  const jobId = action.receipt
    ? parseEventLogs({ abi: jobMarketAbi, eventName: "JobSubmitted", logs: action.receipt.logs })[0]?.args.jobId
    : undefined;

  const escrowFailed = phase === "escrow" && (action.state === "rejected" || action.state === "error");
  const effectivePhase: SubmitPhase =
    phase === "escrow" && action.state === "success" ? "submitted" : escrowFailed ? "error" : phase;
  const effectiveError: SubmitError | null = escrowFailed ? (action.state === "rejected" ? "rejected" : "failed") : error;

  const reset = () => {
    setPhase("idle");
    setError(null);
    action.reset();
  };

  return { phase: effectivePhase, error: effectiveError, escrowState: action.state, escrowHash: action.hash, jobId, submit, reset };
}
