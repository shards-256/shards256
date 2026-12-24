import type { Store } from "@shards256/db";
import type { Hex } from "@shards256/types";
import type { Chain } from "./chain.ts";

const BATCH = 20;

/**
 * Testnet only: approves the node keys that the API has checked, so any wallet can become an operator.
 * On mainnet the approver reviews every TEE report by hand.
 */
export async function approveOperators(store: Store, chain: Chain, approverKey: Hex): Promise<void> {
  const requests = await store.write(
    (sql) => sql<{ operator: Hex; key_set_hash: Hex }[]>`
      select operator, key_set_hash from approval_requests where approved_at is null order by requested_at limit ${BATCH}`,
  );
  for (const { operator, key_set_hash: keySetHash } of requests) {
    if ((await chain.approvedKeySet(operator)) !== keySetHash) {
      console.log(`[orchestrator] approved the node keys of ${operator} in ${await chain.approveKeySet(operator, keySetHash, approverKey)}`);
    }
    // The wallet may have asked for other keys in the meantime.
    await store.write(
      (sql) => sql`update approval_requests set approved_at = now() where operator = ${operator} and key_set_hash = ${keySetHash}`,
    );
  }
}
