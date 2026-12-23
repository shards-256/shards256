import { chainReceiptReader, esploraAnchorReader, verifyReceipt, type ReceiptReport, type SignedReceipt } from "@shards256/sdk";
import { contractAddresses, networkConfig } from "@/config/network";

const { jobMarket, operatorRegistry, epochVerifier } = contractAddresses;

/** Null while a contract is missing on this network, because nothing can be checked without it. */
const sources =
  jobMarket && operatorRegistry && epochVerifier
    ? {
        jobMarket,
        reader: {
          ...chainReceiptReader({ rpcUrl: networkConfig.rpcUrl, jobMarket, operatorRegistry, epochVerifier }),
          readAnchor: esploraAnchorReader(`${networkConfig.bitcoinExplorerUrl}/api`),
        },
      }
    : null;

export const canVerifyReceipts = sources !== null;

/** Checks a receipt from the API against the contracts and Bitcoin, in this browser. Throws when one of them cannot be read. */
export async function verifyInBrowser(jobId: string, receipt: SignedReceipt): Promise<ReceiptReport> {
  if (!sources) throw new Error("The contracts are not deployed on this network");
  const report = await verifyReceipt(receipt, {
    chainId: networkConfig.chain.id,
    jobMarket: sources.jobMarket,
    bitcoinConfirmations: networkConfig.bitcoinConfirmations,
    sources: sources.reader,
  });
  // A valid receipt of another job is not an answer to this question.
  return receipt.body.jobId.toLowerCase() === jobId ? report : { ...report, job: "fail", verified: false };
}
