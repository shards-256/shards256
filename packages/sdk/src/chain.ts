import { jobMarketAbi, operatorRegistryAbi, pqEpochVerifierAbi } from "@shards256/contracts-sdk";
import type { Hex } from "@shards256/types";
import { BaseError, ContractFunctionRevertedError, createPublicClient, http, zeroAddress } from "viem";
import type { ReceiptSources } from "./verify-receipt.ts";

export interface ChainReceiptOptions {
  /** An RPC endpoint you trust, not one named by the API that served the receipt. */
  rpcUrl: string;
  jobMarket: Hex;
  operatorRegistry: Hex;
  epochVerifier: Hex;
}

/** Turns one expected contract error into null. Any other failure is thrown, so it is never read as "not found". */
async function nullOnRevert<Value>(errorName: string, read: Promise<Value>): Promise<Value | null> {
  try {
    return await read;
  } catch (error) {
    const revert = error instanceof BaseError ? error.walk((cause) => cause instanceof ContractFunctionRevertedError) : null;
    if (revert instanceof ContractFunctionRevertedError && revert.data?.errorName === errorName) return null;
    throw error;
  }
}

/** Reads jobs, node keys and epoch roots straight from the contracts. */
export function chainReceiptReader(options: ChainReceiptOptions): Omit<ReceiptSources, "readAnchor"> {
  const client = createPublicClient({ transport: http(options.rpcUrl) });
  return {
    readJob: async (jobId) => {
      const job = await client.readContract({ address: options.jobMarket, abi: jobMarketAbi, functionName: "getJob", args: [jobId] });
      return job.client === zeroAddress ? null : { poolId: job.poolId, operator: job.operator, inputHash: job.payloadHash };
    },
    readNodeKeys: async (operator, at) => {
      const keys = await nullOnRevert(
        "NoKeysAt",
        client.readContract({ address: options.operatorRegistry, abi: operatorRegistryAbi, functionName: "keysAt", args: [operator, BigInt(at)] }),
      );
      return keys && { mldsaKeyHash: keys.mldsaKeyHash, ecdsaAddress: keys.ecdsaAddress };
    },
    // Null until the challenge window is over, and for a cancelled epoch.
    readEpochRoot: (epoch) =>
      nullOnRevert(
        "EpochNotFinal",
        client.readContract({ address: options.epochVerifier, abi: pqEpochVerifierAbi, functionName: "finalReceiptRoot", args: [BigInt(epoch)] }),
      ),
  };
}
