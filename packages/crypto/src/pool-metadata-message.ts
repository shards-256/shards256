import type { Hex } from "viem";

/** Text a pool operator signs to attach or update launchpad metadata (logo, description, socials). */
export const poolMetadataMessage = (poolId: Hex, metadataHash: Hex): string =>
  `Update pool metadata on SHARDS256.

This signature shows that the request comes from the pool operator. It sends no transaction and costs nothing.

Pool: ${poolId.toLowerCase()}
Metadata: ${metadataHash.toLowerCase()}`;
