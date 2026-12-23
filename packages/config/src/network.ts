import { z } from "zod";
import { integerField } from "./fields.ts";

export const APP_ENVS = ["testnet", "mainnet"] as const;
export const appEnvSchema = z.enum(APP_ENVS, { error: 'must be "testnet" or "mainnet"' });
export type AppEnv = z.output<typeof appEnvSchema>;

/** Chain identities, used to reject an env file that mixes networks. */
const EXPECTED = {
  testnet: { chainId: 46_630, bitcoinNetwork: "signet" },
  mainnet: { chainId: 4_663, bitcoinNetwork: "mainnet" },
} as const satisfies Record<AppEnv, { chainId: number; bitcoinNetwork: string }>;

export const networkFields = {
  APP_ENV: appEnvSchema,
  CHAIN_ID: integerField,
  BITCOIN_NETWORK: z.enum(["signet", "mainnet"], { error: 'must be "signet" or "mainnet"' }),
};

interface NetworkEnv {
  APP_ENV: AppEnv;
  CHAIN_ID: number;
  BITCOIN_NETWORK: string;
}

/** Fails when the chain or Bitcoin network does not belong to APP_ENV. */
export function checkNetwork(env: NetworkEnv, context: z.RefinementCtx): void {
  const { chainId, bitcoinNetwork } = EXPECTED[env.APP_ENV];
  if (env.CHAIN_ID !== chainId) {
    context.addIssue({ code: "custom", path: ["CHAIN_ID"], message: `must be ${chainId} on ${env.APP_ENV}` });
  }
  if (env.BITCOIN_NETWORK !== bitcoinNetwork) {
    context.addIssue({ code: "custom", path: ["BITCOIN_NETWORK"], message: `must be ${bitcoinNetwork} on ${env.APP_ENV}` });
  }
}
