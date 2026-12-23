import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";
import { APP_ENVS, ConfigError, loadEnv, WEB_ENV_KEYS, webEnvSchema, type EnvSource, type WebConfig } from "@shards256/config";
import { securityHeaders } from "./src/config/security";

const isDev = process.env.NODE_ENV === "development";

/**
 * Settings of the selected network, from `.env.<APP_ENV>` at the repository root. Build platforms without
 * that file provide the same keys as environment variables. Only the allowlisted web keys are picked, so
 * secrets kept in the same file never enter the web build.
 */
function readWebConfig(): WebConfig {
  const appEnv = APP_ENVS.find((name) => name === process.env.APP_ENV);
  if (!appEnv) throw new ConfigError('APP_ENV must be "testnet" or "mainnet". Use the :testnet or :mainnet scripts.');

  const file = path.resolve(process.cwd(), "../..", `.env.${appEnv}`);
  const source: EnvSource = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : process.env;
  const config = loadEnv(webEnvSchema, Object.fromEntries(WEB_ENV_KEYS.map((key) => [key, source[key]])), "web");
  if (config.APP_ENV !== appEnv) throw new ConfigError(`APP_ENV inside .env.${appEnv} must be ${appEnv}`);
  return config;
}

const webConfig = readWebConfig();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@shards256/contracts-sdk", "@shards256/crypto", "@shards256/sdk", "@shards256/types"],
  env: { WEB_CONFIG: JSON.stringify(webConfig) },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(webConfig, isDev) }];
  },
};

export default nextConfig;
