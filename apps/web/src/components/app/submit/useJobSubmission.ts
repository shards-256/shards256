"use client";

import { useState } from "react";
import { parseEventLogs, stringToHex, type Hex } from "viem";
import { useChainId, useSignMessage } from "wagmi";
import { contractAddresses } from "@/config/network";
import { jobMarketAbi } from "@/lib/contracts/abis";
import { useContractAction } from "@/lib/contracts/useContractAction";
import {
  deriveResultKey,
  encryptForNode,
  matchesRegisteredKey,
  resultKeyMessage,
  type EncryptedPayload,
} from "@/lib/crypto/encryptForNode";
import { indexer } from "@/lib/indexer/client";

/** Client-side phases before the job reaches the network. After escrow, the indexer reports progress. */
export type SubmitPhase = "idle" | "verifying" | "resultKey" | "encrypting" | "uploading" | "escrow" | "submitted" | "error";
export type SubmitError = "noKey" | "keyMismatch" | "keyDenied" | "encrypt" | "upload" | "rejected" | "failed";

interface SubmitInput {
  poolId: Hex;
  template: string;
  file: File;
  paymentWei: bigint;
}

const BYTES32 = 32;

export function useJobSubmission() {
  const [phase, setPhase] = useState<SubmitPhase>("idle");
  const [error, setError] = useState<SubmitError | null>(null);
  const action = useContractAction();
  const chainId = useChainId();
  const { signMessageAsync } = useSignMessage();

  const fail = (reason: SubmitError) => {
    setError(reason);
    setPhase("error");
  };

  const submit = async ({ poolId, template, file, paymentWei }: SubmitInput) => {
    const jobMarket = contractAddresses.jobMarket;
    if (!jobMarket) return;
    setError(null);

    // 1. Fetch the node's key and check it against the hash registered on-chain.
    setPhase("verifying");
    const pool = await indexer.pool(poolId);
    if (pool.status !== "ok" || !pool.data.mlkemPublicKey) return fail("noKey");
    const { mlkemPublicKey } = pool.data;
    if (!(await matchesRegisteredKey(mlkemPublicKey, pool.data.operator.mlkemKeyHash).catch(() => false))) {
      return fail("keyMismatch");
    }

    // 2. Derive the key the node encrypts results back to.
    setPhase("resultKey");
    let resultKey: Hex;
    try {
      resultKey = (await deriveResultKey(await signMessageAsync({ message: resultKeyMessage(chainId) }))).publicKey;
    } catch {
      return fail("keyDenied");
    }

    // 3. Encrypt in the browser.
    setPhase("encrypting");
    let payload: EncryptedPayload;
    try {
      payload = await encryptForNode(file, mlkemPublicKey);
    } catch {
      return fail("encrypt");
    }

    // 4. Upload ciphertext only.
    setPhase("uploading");
    const form = new FormData();
    for (const [name, bytes] of Object.entries({
      ciphertext: payload.ciphertext,
      iv: payload.iv,
      kemCiphertext: payload.kemCiphertext,
      wrappedKey: payload.wrappedKey,
      wrapIv: payload.wrapIv,
    })) {
      form.append(name, new Blob([new Uint8Array(bytes)]));
    }
    form.append("poolId", poolId);
    form.append("resultPublicKey", resultKey);
    const upload = await indexer.uploadPayload(form);
    if (upload.status !== "ok") return fail("upload");

    // 5. submitJob() with payment into escrow.
    setPhase("escrow");
    action.writeContract({
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "submitJob",
      args: [poolId, stringToHex(template, { size: BYTES32 }), payload.payloadHash, upload.data.uri],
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
