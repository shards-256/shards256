import type { AllocationLeaf, EpochBody } from "@shards256/types";
import { encodeAbiParameters, type Hex } from "viem";
import { domainTag, sha256Hex } from "./bytes.ts";

const EPOCH_DOMAIN = domainTag("shards256/epoch/v1");
const ALLOCATION_DOMAIN = domainTag("shards256/allocation/v1");

/** Digest both protocol keys sign, equal to `PQEpochVerifier.hashEpoch`. */
export const hashEpoch = (epoch: EpochBody): Hex =>
  sha256Hex(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "uint64" },
        { type: "uint64" },
        { type: "bytes32" },
        { type: "bytes32" },
      ],
      [
        EPOCH_DOMAIN,
        BigInt(epoch.chainId),
        epoch.epochVerifier,
        BigInt(epoch.number),
        BigInt(epoch.closedAt),
        epoch.receiptRoot,
        epoch.allocationRoot,
      ],
    ),
  );

/** Merkle leaf value of one holder allocation, equal to `RevenueSplitter.hashAllocation`. */
export const hashAllocation = (allocation: AllocationLeaf): Hex =>
  sha256Hex(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "bytes32" },
        { type: "address" },
        { type: "uint256" },
      ],
      [
        ALLOCATION_DOMAIN,
        BigInt(allocation.chainId),
        allocation.revenueSplitter,
        allocation.poolId,
        allocation.holder,
        BigInt(allocation.cumulativeWei),
      ],
    ),
  );
