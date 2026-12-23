"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useContractAction } from "@/lib/contracts/useContractAction";

/** One launch transaction. Its confirmation reloads the onchain state, which opens the next step. */
export function useLaunchAction() {
  const action = useContractAction();
  const queryClient = useQueryClient();
  const settled = action.state === "success";
  useEffect(() => {
    if (settled) void queryClient.invalidateQueries();
  }, [settled, action.hash, queryClient]);
  return action;
}
