"use client";

import { hashManifest, matchesRegisteredKey, uploadMessage } from "@shards256/crypto";
import type { JobTemplateId } from "@shards256/types";
import { useState } from "react";
import { parseEventLogs, stringToHex, type Address, type Hex } from "viem";
import { useSignMessage } from "wagmi";
import { contractAddresses, networkConfig } from "@/config/network";
import { jobMarketAbi } from "@shards256/contracts-sdk";
import { isUserRejection, useContractAction } from "@/lib/contracts/useContractAction";
import { indexer } from "@/lib/indexer/client";
import { sealFile, type SealedFile } from "@/lib/uploads/seal-file";
import { UploadError, uploadFile } from "@/lib/uploads/upload-file";

/** Client-side phases before the job reaches the network. After escrow, the indexer reports progress. */
export type SubmitPhase = "idle" | "verifying" | "encrypting" | "uploading" | "escrow" | "submitted" | "error";
export type SubmitError = "noKey" | "keyMismatch" | "encrypt" | "signature" | "uploadLimit" | "poolClosed" | "upload" | "rejected" | "failed";

interface SubmitInput {
  poolId: Hex;
  template: JobTemplateId;
  client: Address;
  resultPublicKey: Hex;
  file: File;
  paymentWei: bigint;
}

const BYTES32 = 32;
const UPLOAD_ERRORS = { limit: "uploadLimit", poolClosed: "poolClosed", failed: "upload" } as const satisfies Record<UploadError["reason"], SubmitError>;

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
  const { signMessageAsync } = useSignMessage();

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
    let sealed: SealedFile;
    try {
      sealed = await sealFile({
        source: file,
        recipientPublicKey: mlkemPublicKey,
        binding: { purpose: "input", chainId: networkConfig.chain.id, jobMarket, poolId, template, client, resultPublicKey },
      });
    } catch {
      return fail("encrypt");
    }

    // 3. Upload ciphertext only. The wallet signs, so nobody else can use up this wallet's uploads.
    setPhase("uploading");
    const manifestHash = hashManifest(sealed.manifest);
    let uri: string;
    try {
      uri = await uploadFile(sealed, await signMessageAsync({ account: client, message: uploadMessage(manifestHash) }));
    } catch (cause) {
      return fail(cause instanceof UploadError ? UPLOAD_ERRORS[cause.reason] : isUserRejection(cause) ? "signature" : "upload");
    }

    // 4. submitJob() with payment into escrow. The recorded hash covers the whole manifest.
    setPhase("escrow");
    action.writeContract({
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "submitJob",
      args: [poolId, stringToHex(template, { size: BYTES32 }), manifestHash, uri],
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
