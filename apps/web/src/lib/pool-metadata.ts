import { poolMetadataMessage, sha256Hex } from "@shards256/crypto";
import { stringToBytes, type Hex } from "viem";
import { networkConfig } from "@/config/network";

export interface PoolMetadataPayload {
  description?: string;
  websiteUrl?: string;
  xUrl?: string;
  telegramUrl?: string;
  discordUrl?: string;
  logoMime?: "image/png" | "image/jpeg" | "image/webp";
  logoBase64?: string;
}

export const poolLogoUrl = (poolId: string): string => `${networkConfig.apiUrl}/pools/${poolId}/logo`;

/** Signs and uploads optional launchpad metadata (logo, description, social links) for a newly created pool. */
export async function savePoolMetadata(
  poolId: Hex,
  metadata: PoolMetadataPayload,
  signMessage: (message: string) => Promise<Hex>,
): Promise<void> {
  const logoBytes = metadata.logoBase64
    ? Uint8Array.from(atob(metadata.logoBase64), (c) => c.charCodeAt(0))
    : null;
  const canonical = JSON.stringify({
    description: metadata.description ?? "",
    websiteUrl: metadata.websiteUrl ?? "",
    xUrl: metadata.xUrl ?? "",
    telegramUrl: metadata.telegramUrl ?? "",
    discordUrl: metadata.discordUrl ?? "",
    logoMime: metadata.logoMime ?? "",
    logoHash: logoBytes ? sha256Hex(logoBytes) : "",
  });
  const signature = await signMessage(poolMetadataMessage(poolId, sha256Hex(stringToBytes(canonical))));
  const response = await fetch(`${networkConfig.apiUrl}/pools/${poolId}/metadata`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ metadata, signature }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Failed to save pool metadata");
  }
}
