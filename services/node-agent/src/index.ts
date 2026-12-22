import type { Hex, JobTemplateId } from "@shard256/types";

export interface NodeAgentConfig {
  operatorAddress: Hex;
  poolId: string;
  supportedTemplates: readonly JobTemplateId[];
  teeEnabled: boolean;
}

/**
 * Entrypoint stub for the GPU node daemon (TEE attestation, ML-DSA/ML-KEM identity,
 * enclave decryption, and hybrid receipt signing).
 */
export function describeNodeAgent(config: NodeAgentConfig): string {
  return `node-agent(${config.poolId}) tee=${config.teeEnabled} templates=${config.supportedTemplates.join(",")}`;
}
