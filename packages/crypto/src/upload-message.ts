import type { Hex } from "viem";

/** Text the client's wallet signs before an upload. The manifest hash also covers the chain, pool and wallet. */
export const uploadMessage = (manifestHash: Hex): string =>
  `Upload an encrypted file to SHARDS256.

This signature shows that the file comes from your wallet. It sends no transaction and costs nothing.

File: ${manifestHash.toLowerCase()}`;
