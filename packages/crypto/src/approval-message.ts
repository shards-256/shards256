import type { Hex } from "viem";

/** Text an operator's wallet signs to ask for the approval of its node keys on testnet. */
export const approvalMessage = (keySetHash: Hex): string =>
  `Request approval of node keys on SHARDS256 testnet.

This signature shows that the request comes from your wallet. It sends no transaction and costs nothing.

Key set: ${keySetHash.toLowerCase()}`;
