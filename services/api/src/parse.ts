import type { Hex } from "@shards256/types";
import { z } from "zod";
import { RequestError } from "./http.ts";

/** ML-KEM-768 key followed by an X25519 key. */
export const HYBRID_KEM_KEY_BYTES = 1_216;

export const hexOf = (bytes: number) =>
  z
    .string()
    .regex(new RegExp(`^0x[\\da-fA-F]{${bytes * 2}}$`), { error: `must be ${bytes} bytes as 0x hex` })
    .transform((value) => value.toLowerCase() as Hex);

/** Signatures of smart accounts are longer than the 65 bytes of a normal wallet. */
export const walletSignature = z
  .string()
  .regex(/^0x([\da-f]{2}){65,4096}$/i, { error: "must be a wallet signature" })
  .transform((value) => value as Hex);

export function parse<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  throw new RequestError(400, `${issue.path.join(".") || "body"}: ${issue.message}`);
}

export function parseJson<Schema extends z.ZodType>(schema: Schema, body: Buffer): z.output<Schema> {
  let value: unknown;
  try {
    value = JSON.parse(body.toString("utf8"));
  } catch {
    throw new RequestError(400, "The body is not valid JSON");
  }
  return parse(schema, value);
}
