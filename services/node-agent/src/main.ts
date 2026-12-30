/** Reports to the API that the node is up, and runs the jobs of its operator when a runner image is set. */
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ConfigError, describeError, loadEnv, nodeAgentEnvSchema, type NodeAgentEnv } from "@shards256/config";
import { NODE_HEARTBEAT_SECONDS, type Hex } from "@shards256/types";
import { createPublicClient, http } from "viem";
import { publicKeyToAddress } from "viem/utils";
import { postSigned, sendPublicKeys, type ApiOptions } from "./api-client.ts";
import { prepareImage } from "./container.ts";
import { describeGpus, readGpus } from "./gpus.ts";
import { BUILTIN_RUNNER_IMAGE, clearWork, runOpenJobs, type ActiveKeys, type JobOptions } from "./jobs.ts";
import { openOutbox } from "./outbox.ts";
import { openEncryptionKey, openRegisteredKeySet, readRegisteredKeys, type RegisteredKeysOptions } from "./registered-keys.ts";

/** Twice per interval that the API counts, so a slow request does not leave a gap in the uptime. */
const REPORT_INTERVAL_MS = (NODE_HEARTBEAT_SECONDS * 1000) / 2;
const JOB_INTERVAL_MS = 5_000;
/** Next to the keystore, which the operator already keeps on a lasting disk. */
const OUTBOX_DIRECTORY = "outbox";
const WORK_DIRECTORY = "work";

function readEnv(): NodeAgentEnv {
  try {
    return loadEnv(nodeAgentEnvSchema, process.env, "node-agent");
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

const env = readEnv();
const chain = createPublicClient({ transport: http(env.WEB_RPC_URL) });
const identity = { chainId: env.CHAIN_ID, operatorRegistry: env.CONTRACT_OPERATOR_REGISTRY_ADDRESS, operator: env.NODE_AGENT_OPERATOR_ADDRESS };
const api: ApiOptions = { ...identity, apiUrl: env.WEB_API_URL };
const keystorePath = resolve(env.NODE_AGENT_KEYSTORE_PATH);
const registered: RegisteredKeysOptions = { ...identity, chain, keystorePath, passphrase: env.NODE_AGENT_KEYSTORE_PASSPHRASE };

/** Null until the API has accepted a heartbeat with these keys. */
let active: (ActiveKeys & { mldsaKeyHash: Hex }) | null = null;

async function report(): Promise<string> {
  const keys = await readRegisteredKeys(registered);
  if (!keys) return "Waiting: this operator has not registered its node keys yet";
  let current = active;
  if (current?.mldsaKeyHash !== keys.mldsaKeyHash) {
    const keySet = await openRegisteredKeySet(registered, keys.mldsaKeyHash);
    // The API needs the full keys to check the heartbeat.
    await sendPublicKeys(api, keySet);
    console.log(`[node-agent] The API has the keys of node ${publicKeyToAddress(keySet.publicKeys.ecdsaPublicKey)}`);
    current = { ...keys, keySet };
  }
  await postSigned(api, current!.keySet, "/node/heartbeat");
  active = current;
  return "Online: the API accepts the heartbeats of this node";
}

const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stopping.abort());

/** Repeats a task until the agent stops. Only a changed status is logged: a line for every round would bury the others. */
async function repeat(intervalMs: number, task: () => Promise<string | null>): Promise<void> {
  let lastStatus: string | null = null;
  while (!stopping.signal.aborted) {
    let status: string | null;
    try {
      status = await task();
    } catch (error) {
      if (stopping.signal.aborted) return;
      status = `Will try again: ${describeError(error)}`;
    }
    if (status !== null && status !== lastStatus) console.log(`[node-agent] ${status}`);
    lastStatus = status;
    await sleep(intervalMs, undefined, { signal: stopping.signal }).catch(() => undefined);
  }
}

function startJobs(image: string): Promise<void> {
  const outbox = openOutbox(join(dirname(keystorePath), OUTBOX_DIRECTORY));
  const options: JobOptions = {
    api,
    chain,
    jobMarket: env.CONTRACT_JOB_MARKET_ADDRESS,
    image,
    outbox,
    workDirectory: join(dirname(keystorePath), WORK_DIRECTORY),
    openEncryptionKey: (mlkemKeyHash) => openEncryptionKey(registered, mlkemKeyHash),
  };
  let imageReady = false;
  return repeat(JOB_INTERVAL_MS, async () => {
    if (!imageReady) {
      await clearWork(options);
      if (image === BUILTIN_RUNNER_IMAGE) {
        console.log("[node-agent] Ready for jobs with built-in runner");
      } else {
        const gpus = await readGpus();
        await prepareImage(image, stopping.signal);
        console.log(`[node-agent] Ready for jobs with ${image} on ${describeGpus(gpus)}, driver ${gpus[0]!.driverVersion}`);
      }
      imageReady = true;
    }
    if (!active) return null;
    const problem = await runOpenJobs(options, active, stopping.signal);
    return (await outbox.flush(api, active.keySet)) ?? problem;
  });
}

if (!env.NODE_AGENT_RUNNER_IMAGE) console.log("[node-agent] NODE_AGENT_RUNNER_IMAGE is not set, so this node takes no jobs");
await Promise.all([repeat(REPORT_INTERVAL_MS, report), env.NODE_AGENT_RUNNER_IMAGE && startJobs(env.NODE_AGENT_RUNNER_IMAGE)]);
