import type { NodeRequest } from "@shards256/types";
import { encodeAbiParameters, type Hex } from "viem";
import { domainTag, sha256Hex } from "./bytes.ts";

const NODE_REQUEST_DOMAIN = domainTag("shards256/node-request/v1");

/** Digest a node signs with both keys for one API request. */
export const hashNodeRequest = (request: NodeRequest): Hex =>
  sha256Hex(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "address" },
        { type: "string" },
        { type: "string" },
        { type: "uint64" },
        { type: "bytes32" },
      ],
      [
        NODE_REQUEST_DOMAIN,
        BigInt(request.chainId),
        request.operatorRegistry,
        request.operator,
        request.method,
        request.path,
        BigInt(request.sentAt),
        request.bodyHash,
      ],
    ),
  );
