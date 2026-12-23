import type { WebConfig } from "@shards256/config";

/**
 * Public settings of this build. next.config.ts validates the env file, keeps the allowlisted web keys
 * only and inlines them as one JSON value. Everything in here is visible in the browser: never add a
 * secret to the web env schema.
 */
export const webConfig = JSON.parse(process.env.WEB_CONFIG as string) as WebConfig;
