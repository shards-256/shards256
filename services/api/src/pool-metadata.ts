import { poolMetadataMessage, sha256Hex } from "@shards256/crypto";
import type { Store } from "@shards256/db";
import type { Hex } from "@shards256/types";
import { stringToBytes, type PublicClient } from "viem";
import { z } from "zod";
import { RequestError } from "./http.ts";
import { hexOf, parse, parseJson, walletSignature } from "./parse.ts";

const MAX_LOGO_BYTES = 512 * 1024;
const ALLOWED_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;

const optionalUrl = z
  .string()
  .trim()
  .max(200)
  .refine((value) => value === "" || /^https?:\/\/.+/i.test(value), { error: "must start with http:// or https://" })
  .optional();

const metadataBodySchema = z
  .strictObject({
    description: z.string().trim().max(500).optional(),
    websiteUrl: optionalUrl,
    xUrl: optionalUrl,
    telegramUrl: optionalUrl,
    discordUrl: optionalUrl,
    logoMime: z.enum(ALLOWED_MIMES).optional(),
    logoBase64: z.string().max(Math.ceil((MAX_LOGO_BYTES * 4) / 3) + 16).optional(),
  })
  .refine((data) => (data.logoMime === undefined) === (data.logoBase64 === undefined), {
    error: "logoMime and logoBase64 must be provided together",
  });

const requestSchema = z.strictObject({
  metadata: metadataBodySchema,
  signature: walletSignature,
});

export interface PoolMetadataOptions {
  store: Store;
  chain: PublicClient;
}

export interface PoolLogoResult {
  mime: string;
  data: Buffer;
}

export function createPoolMetadata({ store, chain }: PoolMetadataOptions) {
  return {
    save: async (rawPoolId: string, body: Buffer): Promise<{ ok: true }> => {
      const poolId = parse(hexOf(32), rawPoolId);
      const { metadata, signature } = parseJson(requestSchema, body);

      let logoBuffer: Buffer | null = null;
      if (metadata.logoBase64 !== undefined) {
        logoBuffer = Buffer.from(metadata.logoBase64, "base64");
        if (logoBuffer.length === 0 || logoBuffer.length > MAX_LOGO_BYTES) {
          throw new RequestError(400, `Logo must be between 1 byte and ${MAX_LOGO_BYTES} bytes`);
        }
      }

      const [pool] = await store.read((sql) => sql<{ operator: Hex }[]>`select operator from pools where id = ${poolId}`);
      if (!pool) throw new RequestError(404, "Pool not found");

      const canonical = JSON.stringify({
        description: metadata.description ?? "",
        websiteUrl: metadata.websiteUrl ?? "",
        xUrl: metadata.xUrl ?? "",
        telegramUrl: metadata.telegramUrl ?? "",
        discordUrl: metadata.discordUrl ?? "",
        logoMime: metadata.logoMime ?? "",
        logoHash: logoBuffer ? sha256Hex(logoBuffer) : "",
      });
      const message = poolMetadataMessage(poolId, sha256Hex(stringToBytes(canonical)));
      const signed = await chain.verifyMessage({ address: pool.operator, message, signature });
      if (!signed) throw new RequestError(401, "The signature is not from the pool operator");

      await store.write(
        (sql) => sql`
          insert into pool_metadata (pool_id, description, website_url, x_url, telegram_url, discord_url, logo_mime, logo_data)
          values (
            ${poolId},
            ${metadata.description || null},
            ${metadata.websiteUrl || null},
            ${metadata.xUrl || null},
            ${metadata.telegramUrl || null},
            ${metadata.discordUrl || null},
            ${metadata.logoMime ?? null},
            ${logoBuffer}
          )
          on conflict (pool_id) do update set
            description = excluded.description,
            website_url = excluded.website_url,
            x_url = excluded.x_url,
            telegram_url = excluded.telegram_url,
            discord_url = excluded.discord_url,
            logo_mime = excluded.logo_mime,
            logo_data = excluded.logo_data,
            updated_at = now()`,
      );
      return { ok: true };
    },

    readLogo: async (rawPoolId: string): Promise<PoolLogoResult | null> => {
      const poolId = parse(hexOf(32), rawPoolId);
      const [row] = await store.read(
        (sql) => sql<{ logo_mime: string | null; logo_data: Buffer | null }[]>`
          select logo_mime, logo_data from pool_metadata where pool_id = ${poolId}`,
      );
      if (!row?.logo_mime || !row.logo_data) return null;
      return { mime: row.logo_mime, data: row.logo_data };
    },
  };
}
