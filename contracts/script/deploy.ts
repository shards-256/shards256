/**
 * Validates the deployment environment, then runs Deploy.s.sol with Foundry.
 *
 *   npm run deploy:testnet                 simulates against the live chain and sends nothing
 *   npm run deploy:testnet -- --broadcast  sends the transactions
 */
import { spawnSync } from "node:child_process";
import { ConfigError, deployEnvSchema, loadEnv, type DeployEnv } from "@shards256/config";
import { encodeMldsaVerifierKey } from "@shards256/crypto";
import { createPublicClient, http } from "viem";

const BROADCAST_FLAG = "--broadcast";

const flags = process.argv.slice(2);
const unknownFlag = flags.find((flag) => flag !== BROADCAST_FLAG);
if (unknownFlag) throw new Error(`Unknown option ${unknownFlag}. Only ${BROADCAST_FLAG} is allowed.`);

function readEnv(): DeployEnv {
  try {
    return loadEnv(deployEnvSchema, process.env, "contract deployment");
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

const env = readEnv();
const startBlock = await createPublicClient({ transport: http(env.DEPLOY_RPC_URL) }).getBlockNumber();
const { status, error } = spawnSync("forge", ["script", "script/Deploy.s.sol:Deploy", "--rpc-url", "target", "--slow", ...flags], {
  stdio: "inherit",
  env: {
    ...process.env,
    // foundry.toml reads the RPC URL, and Deploy.s.sol the key, from the environment. Neither shows up in the process list.
    DEPLOY_RPC_URL: env.DEPLOY_RPC_URL,
    DEPLOY_START_BLOCK: startBlock.toString(),
    EPOCH_MLDSA_VERIFIER_KEY: encodeMldsaVerifierKey(env.EPOCH_MLDSA_PUBLIC_KEY as `0x${string}`),
    POOL_TEMPLATES: env.POOL_TEMPLATES.join(","),
  },
});
if (error) throw error;
process.exit(status ?? 1);
