"use client";

import type { NodeRegistration } from "@shards256/types";
import { useState } from "react";
import type { Address } from "viem";
import { useSignMessage } from "wagmi";
import { operatorCopy } from "@/content/apps";
import { cn } from "@/lib/cn";
import { isUserRejection } from "@/lib/contracts/useContractAction";
import { requestApproval } from "@/lib/registration";
import controls from "../controls.module.css";

const copy = operatorCopy.approval;

type Status = "idle" | "signing" | "requested" | "rejected" | "failed";

/** Asks for the approval of the keys in the registration file. The approval itself shows up in the contract. */
export function ApprovalRequestForm({ account, registration }: { account: Address; registration: NodeRegistration }) {
  const [status, setStatus] = useState<Status>("idle");
  const { signMessageAsync } = useSignMessage();

  const send = async () => {
    setStatus("signing");
    try {
      await requestApproval(registration, (message) => signMessageAsync({ account, message }));
      setStatus("requested");
    } catch (error) {
      setStatus(isUserRejection(error) ? "rejected" : "failed");
    }
  };

  return (
    <>
      {status !== "requested" && (
        <button type="button" className={cn(controls.button, controls.start)} disabled={status === "signing"} onClick={() => void send()}>
          {status === "signing" ? copy.signing : copy.submit}
        </button>
      )}
      <p className={cn(controls.note, (status === "rejected" || status === "failed") && controls.error)} role="status">
        {status === "requested" ? copy.requested : status === "rejected" ? copy.rejected : status === "failed" ? copy.failed : copy.hint}
      </p>
    </>
  );
}
