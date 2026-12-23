import { describeNodeAgent } from "./index.ts";

const summary = describeNodeAgent({
  operatorAddress: "0x0000000000000000000000000000000000000000",
  poolId: process.env.POOL_ID ?? "unassigned",
  supportedTemplates: ["general-inference"],
  teeEnabled: process.env.TEE_ENABLED === "true",
});

console.log(`[node-agent] started: ${summary}`);

const keepAlive = setInterval(() => {
  // Heartbeat loop placeholder
}, 60_000);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    clearInterval(keepAlive);
    process.exit(0);
  });
}
