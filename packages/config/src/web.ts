import { z } from "zod";
import { addressField, integerField, listField, publicOriginField, urlField } from "./fields.ts";
import { checkNetwork, networkFields } from "./network.ts";

const MAX_SLIPPAGE_BPS = 10_000;

const slippageField = listField.pipe(
  z.array(integerField.refine((bps) => bps < MAX_SLIPPAGE_BPS, { error: "must be below 10000" })).min(1),
);

const webFields = z.object({
  ...networkFields,
  WEB_SITE_URL: publicOriginField,
  WEB_API_URL: publicOriginField,
  WEB_RPC_URL: publicOriginField,
  CHAIN_EXPLORER_URL: urlField,
  BITCOIN_EXPLORER_URL: urlField,
  BITCOIN_CONFIRMATIONS: integerField,
  MAX_UPLOAD_BYTES: integerField,
  WEB_SLIPPAGE_OPTIONS_BPS: slippageField,
  WEB_DEFAULT_SLIPPAGE_BPS: integerField,

  // Optional: without it, only wallets injected by the browser are offered.
  WALLETCONNECT_PROJECT_ID: z.string().optional(),

  // Optional: a link is published only when it is set.
  WEB_X_URL: urlField.optional(),
  WEB_GITHUB_URL: urlField.optional(),
  WEB_DOCS_URL: urlField.optional(),
  WEB_CONTACT_EMAIL: z.email({ error: "must be an email address" }).optional(),

  // Optional: only the address of the project, where the browser sends encrypted files. Without it, no job can be submitted.
  SUPABASE_URL: publicOriginField.optional(),

  // Optional until the contract is deployed: an action without its contract stays closed.
  CONTRACT_JOB_MARKET_ADDRESS: addressField.optional(),
  CONTRACT_OPERATOR_REGISTRY_ADDRESS: addressField.optional(),
  CONTRACT_OPERATOR_STAKING_ADDRESS: addressField.optional(),
  CONTRACT_POOL_FACTORY_ADDRESS: addressField.optional(),
  CONTRACT_EPOCH_VERIFIER_ADDRESS: addressField.optional(),
  CONTRACT_REVENUE_SPLITTER_ADDRESS: addressField.optional(),
  CONTRACT_ETH_TRADE_ROUTER_ADDRESS: addressField.optional(),
});

/** The only env keys the web app may read. Everything here ends up in the browser. */
export const WEB_ENV_KEYS = Object.keys(webFields.shape) as readonly (keyof typeof webFields.shape)[];

export const webEnvSchema = webFields.superRefine((env, context) => {
  checkNetwork(env, context);
  if (!env.WEB_SLIPPAGE_OPTIONS_BPS.includes(env.WEB_DEFAULT_SLIPPAGE_BPS)) {
    context.addIssue({
      code: "custom",
      path: ["WEB_DEFAULT_SLIPPAGE_BPS"],
      message: "must be one of WEB_SLIPPAGE_OPTIONS_BPS",
    });
  }
});

export type WebConfig = z.output<typeof webEnvSchema>;
