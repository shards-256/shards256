import { JOB_TEMPLATE_IDS } from "@shards256/types";
import { z } from "zod";
import {
  addressField,
  booleanField,
  bytes32Field,
  certificateField,
  databaseUrlField,
  integerField,
  listField,
  portField,
  publicOriginField,
  schemaNameField,
  urlField,
} from "./fields.ts";
import { type AppEnv, checkNetwork, networkFields } from "./network.ts";

const databaseFields = {
  DATABASE_URL: databaseUrlField,
  DATABASE_SCHEMA: schemaNameField,
  /** Optional: root certificate from the Supabase database settings. With it, the server also has to prove its identity. */
  DATABASE_CA_CERTIFICATE: certificateField.optional(),
};

/** Backend access to the chain. The endpoint may carry a provider key, unlike WEB_RPC_URL. */
const chainFields = {
  CHAIN_RPC_URL: urlField,
  CONTRACT_OPERATOR_REGISTRY_ADDRESS: addressField,
  CONTRACT_OPERATOR_STAKING_ADDRESS: addressField,
  CONTRACT_POOL_FACTORY_ADDRESS: addressField,
  CONTRACT_JOB_MARKET_ADDRESS: addressField,
  CONTRACT_EPOCH_VERIFIER_ADDRESS: addressField,
  CONTRACT_REVENUE_SPLITTER_ADDRESS: addressField,
};

function checkDatabase(
  env: { APP_ENV: AppEnv; DATABASE_SCHEMA: string },
  context: z.RefinementCtx,
): void {
  // The schema name carries the network, so testnet data cannot be written to mainnet tables.
  if (!env.DATABASE_SCHEMA.endsWith(`_${env.APP_ENV}`)) {
    context.addIssue({ code: "custom", path: ["DATABASE_SCHEMA"], message: `must end with _${env.APP_ENV}` });
  }
}

export const databaseEnvSchema = z
  .object({ ...networkFields, ...databaseFields })
  .superRefine(checkNetwork)
  .superRefine(checkDatabase);

export const apiEnvSchema = z
  .object({
    ...networkFields,
    ...databaseFields,
    API_PORT: portField,
    ...chainFields,
    BITCOIN_CONFIRMATIONS: integerField,
    MAX_UPLOAD_BYTES: integerField,
    /** The only origin that may call the API from a browser. */
    WEB_SITE_URL: publicOriginField,
  })
  .superRefine(checkNetwork)
  .superRefine(checkDatabase);

export const indexerEnvSchema = z
  .object({
    ...networkFields,
    ...databaseFields,
    INDEXER_PORT: portField,
    ...chainFields,
    /** `startBlock` in contracts/deployments. Events before it do not exist. */
    INDEXER_START_BLOCK: integerField,
  })
  .superRefine(checkNetwork)
  .superRefine(checkDatabase);

export const orchestratorEnvSchema = z
  .object({
    ...networkFields,
    ...databaseFields,
    ORCHESTRATOR_PORT: portField,
    ...chainFields,
    /** SECRET. Both protocol keys sign every epoch. PQEpochVerifier holds their public halves. */
    PROTOCOL_MLDSA_SEED: bytes32Field,
    /** SECRET. This account also sends the transactions, so it needs ETH for gas. */
    PROTOCOL_ECDSA_PRIVATE_KEY: bytes32Field,
  })
  .superRefine(checkNetwork)
  .superRefine(checkDatabase);

export const nodeAgentEnvSchema = z
  .object({
    ...networkFields,
    NODE_AGENT_OPERATOR_ADDRESS: addressField,
    NODE_AGENT_POOL_ID: bytes32Field,
    NODE_AGENT_SUPPORTED_TEMPLATES: listField.pipe(
      z
        .array(
          z.enum(JOB_TEMPLATE_IDS, {
            error: "contains an unknown job template",
          }),
        )
        .min(1, { error: "must list at least one job template" }),
    ),
    NODE_AGENT_TEE_ENABLED: booleanField,
  })
  .superRefine(checkNetwork);

export type DatabaseEnv = Pick<z.output<typeof databaseEnvSchema>, keyof typeof databaseFields>;
export type ApiEnv = z.output<typeof apiEnvSchema>;
export type IndexerEnv = z.output<typeof indexerEnvSchema>;
export type OrchestratorEnv = z.output<typeof orchestratorEnvSchema>;
export type NodeAgentEnv = z.output<typeof nodeAgentEnvSchema>;
