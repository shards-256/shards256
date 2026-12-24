import type { SignedReceipt } from "@shards256/sdk";
import { useQuery } from "@tanstack/react-query";
import { canVerifyReceipts, verifyInBrowser } from "./verify";

/** Checks a receipt once, whichever components of the page show the outcome. */
export const useReceiptReport = (jobId: string, receipt: SignedReceipt) =>
  useQuery({
    queryKey: ["receipt-checks", jobId, receipt],
    queryFn: () => verifyInBrowser(jobId, receipt),
    enabled: canVerifyReceipts,
  });
