import type { z } from "zod";

export type EnvSource = Readonly<Record<string, string | undefined>>;

/** Raised when a service environment is incomplete or invalid. Messages name keys, never values. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

/** Empty values, as left in the `.env.*.example` files, count as missing. */
const dropEmptyValues = (source: EnvSource): Record<string, string> =>
  Object.fromEntries(
    Object.entries(source).flatMap(([key, value]) => (value?.trim() ? [[key, value.trim()] as const] : [])),
  );

/**
 * Validates the environment of one service. There are no default values: every missing or invalid
 * key is listed and the service refuses to start.
 */
export function loadEnv<Schema extends z.ZodType>(schema: Schema, source: EnvSource, service: string): z.output<Schema> {
  const result = schema.safeParse(dropEmptyValues(source));
  if (result.success) return result.data;

  const issues = result.error.issues.map(({ code, path, message }) => {
    const missing = code === "invalid_type";
    return `  ${path.join(".")}: ${missing ? "is required" : message}`;
  });
  throw new ConfigError(`Invalid environment for ${service}:\n${[...new Set(issues)].join("\n")}`);
}
