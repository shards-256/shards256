import { z } from "zod";
import {
  addressField,
  booleanField,
  bytes32Field,
  certificateField,
  databaseUrlField,
  imageDigestField,
  integerField,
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
    SUPABASE_URL: publicOriginField,
    /** SECRET. Bypasses every access rule of the Supabase project. */
    SUPABASE_SECRET_KEY: z.string(),
    /** Private bucket for encrypted payloads. */
    SUPABASE_STORAGE_BUCKET: z.string(),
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
    /** SECRET. Key of SLASHER_ADDRESS. It proposes slashes, so it needs ETH for gas too. */
    SLASHER_PRIVATE_KEY: bytes32Field,
    /** SECRET, testnet only. Key of OPERATOR_APPROVER_ADDRESS, which approves node keys without a review there. Needs ETH for gas. */
    OPERATOR_APPROVER_PRIVATE_KEY: bytes32Field.optional(),
  })
  .superRefine(checkNetwork)
  .superRefine(({ APP_ENV, OPERATOR_APPROVER_PRIVATE_KEY }, context) => {
    if ((APP_ENV === "testnet") === (OPERATOR_APPROVER_PRIVATE_KEY !== undefined)) return;
    const message = APP_ENV === "testnet" ? "is required" : "must be empty on mainnet, where every approval needs a review";
    context.addIssue({ code: "custom", path: ["OPERATOR_APPROVER_PRIVATE_KEY"], message });
  })
  .superRefine(checkDatabase);

export const bitcoinWorkerEnvSchema = z
  .object({
    ...networkFields,
    ...databaseFields,
    BITCOIN_WORKER_PORT: portField,
    CHAIN_RPC_URL: urlField,
    CONTRACT_POOL_FACTORY_ADDRESS: addressField,
    BITCOIN_CONFIRMATIONS: integerField,
    /** SECRET. JSON-RPC of a Bitcoin Core node with -txindex. The URL of a hosted node holds its API key. */
    BITCOIN_RPC_URL: urlField,
    /** UniSat Open API of BITCOIN_NETWORK. It indexes the Runes. */
    UNISAT_API_URL: urlField,
    /** SECRET. */
    UNISAT_API_KEY: z.string(),
    /** SECRET. Pays the Bitcoin fees and never holds Runes. */
    BITCOIN_FEE_PRIVATE_KEY: bytes32Field,
    /** Address that receives every Rune supply. Its keys are held by the custody signers, never by a service. */
    BITCOIN_CUSTODY_ADDRESS: z.string(),
    /** SECRET. Key of RESERVE_ATTESTOR_ADDRESS. The account needs ETH for gas. */
    RESERVE_ATTESTOR_PRIVATE_KEY: bytes32Field,
    /** SECRET. Key of POOL_ACTIVATOR_ADDRESS. The account needs ETH for gas. */
    POOL_ACTIVATOR_PRIVATE_KEY: bytes32Field,
  })
  .superRefine(checkNetwork)
  .superRefine(checkDatabase);

const nodeIdentityFields = {
  NODE_AGENT_OPERATOR_ADDRESS: addressField,
  CONTRACT_OPERATOR_REGISTRY_ADDRESS: addressField,
  NODE_AGENT_KEYSTORE_PATH: z.string(),
  /** SECRET. Opens the keystore file. */
  NODE_AGENT_KEYSTORE_PASSPHRASE: z.string(),
};

/** For the key commands, which run before the operator is registered. */
export const nodeKeysEnvSchema = z
  .object({ ...networkFields, ...nodeIdentityFields, NODE_AGENT_TEE_ENABLED: booleanField })
  .superRefine(checkNetwork)
  .superRefine((env, context) => {
    if (env.APP_ENV === "mainnet" && !env.NODE_AGENT_TEE_ENABLED) {
      context.addIssue({ code: "custom", path: ["NODE_AGENT_TEE_ENABLED"], message: "must be true on mainnet" });
    }
  });

/** A node belongs to its operator, so it only uses the public endpoints that the web app uses too. */
export const nodeAgentEnvSchema = z
  .object({
    ...networkFields,
    ...nodeIdentityFields,
    WEB_API_URL: publicOriginField,
    WEB_RPC_URL: publicOriginField,
    CONTRACT_JOB_MARKET_ADDRESS: addressField,
    /** Optional: container image that runs the jobs (or "builtin" for in-container runner). */
    NODE_AGENT_RUNNER_IMAGE: z.union([z.literal("builtin"), imageDigestField]).optional(),
  })
  .superRefine(checkNetwork);

export type DatabaseEnv = Pick<z.output<typeof databaseEnvSchema>, keyof typeof databaseFields>;
export type ApiEnv = z.output<typeof apiEnvSchema>;
export type IndexerEnv = z.output<typeof indexerEnvSchema>;
export type OrchestratorEnv = z.output<typeof orchestratorEnvSchema>;
export type BitcoinWorkerEnv = z.output<typeof bitcoinWorkerEnvSchema>;
export type NodeKeysEnv = z.output<typeof nodeKeysEnvSchema>;
export type NodeAgentEnv = z.output<typeof nodeAgentEnvSchema>;
