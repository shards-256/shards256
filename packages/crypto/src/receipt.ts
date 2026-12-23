import type { ReceiptBody } from "@shards256/types";
import { encodeAbiParameters, type Hex } from "viem";
import { domainTag, sha256Hex } from "./bytes.ts";

const RECEIPT_DOMAIN = domainTag("shards256/receipt/v1");

/** Digest a node signs, equal to `sha256(abi.encode(...))` in Solidity. It is also the receipt's Merkle leaf value. */
export const hashReceipt = (receipt: ReceiptBody): Hex =>
  sha256Hex(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "address" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "uint64" },
        { type: "uint64" },
        { type: "uint64" },
      ],
      [
        RECEIPT_DOMAIN,
        BigInt(receipt.chainId),
        receipt.jobMarket,
        receipt.jobId,
        receipt.poolId,
        receipt.operator,
        receipt.inputHash,
        receipt.outputHash,
        receipt.attestationDigest,
        BigInt(receipt.gpuSeconds),
        BigInt(receipt.startedAt),
        BigInt(receipt.finishedAt),
      ],
    ),
  );
