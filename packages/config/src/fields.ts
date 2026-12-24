import { z } from "zod";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

const parseUrl = (value: string): URL | null => (URL.canParse(value) ? new URL(value) : null);

const stripTrailingSlash = (value: string): string => value.replace(/\/+$/, "");

/** HTTPS URL without a trailing slash. Plain HTTP is accepted for local development only. */
export const urlField = z
  .string()
  .refine(
    (value) => {
      const url = parseUrl(value);
      return url !== null && (url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname)));
    },
    { error: "must be an https URL (http is allowed for localhost)" },
  )
  .transform(stripTrailingSlash);

/**
 * URL that is sent to the browser. Provider keys live in the user info, path or query of an endpoint,
 * so anything beyond the origin is rejected.
 */
export const publicOriginField = urlField.refine(
  (value) => {
    const url = parseUrl(value);
    return url !== null && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  },
  { error: "is visible in the browser, so it must be a plain origin without a path, query or credentials" },
);

export const integerField = z
  .string()
  .regex(/^\d+$/, { error: "must be a whole number" })
  .transform(Number)
  .refine((value) => Number.isSafeInteger(value) && value > 0, { error: "must be a positive whole number" });

export const portField = integerField.refine((value) => value <= 65_535, { error: "must be a valid port" });

export const booleanField = z
  .enum(["true", "false"], { error: 'must be "true" or "false"' })
  .transform((value) => value === "true");

export const addressField = z
  .string()
  .regex(/^0x[\da-fA-F]{40}$/, { error: "must be a 0x address" })
  .refine((value) => !/^0x0{40}$/.test(value), { error: "must not be the zero address" })
  .transform((value) => value as `0x${string}`);

export const bytes32Field = z
  .string()
  .regex(/^0x[\da-fA-F]{64}$/, { error: "must be a 0x bytes32 value" })
  .transform((value) => value as `0x${string}`);

export const listField = z.string().transform((value) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean),
);

export const databaseUrlField = z.string().refine(
  (value) => {
    const url = parseUrl(value);
    return url !== null && (url.protocol === "postgres:" || url.protocol === "postgresql:") && url.hostname !== "";
  },
  { error: "must be a postgresql:// connection string" },
);

/** Hosts a service may reach without TLS. */
export const isLocalHost = (hostname: string): boolean => LOCAL_HOSTS.has(hostname);

export const certificateField = z
  .string()
  .regex(/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----$/, { error: "must be a PEM certificate" });

export const schemaNameField = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,62}$/, { error: "must use lowercase letters, digits and underscores" });

/** A tag can point to another image tomorrow. A digest cannot. */
export const imageDigestField = z
  .string()
  .regex(/^[a-z\d][\w./:-]*@sha256:[\da-f]{64}$/, { error: "must be an image with its digest, like ghcr.io/team/image@sha256:..." });
