import { loadEnv, nodeAgentEnvSchema } from "@shards256/config";

loadEnv(nodeAgentEnvSchema, process.env, "node-agent");

// A process that stays up without doing work would look like a running node.
console.error("[node-agent] The configuration is valid, but this version cannot run jobs yet.");
process.exit(1);
