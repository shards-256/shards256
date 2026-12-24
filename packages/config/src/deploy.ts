import { JOB_TEMPLATE_IDS } from "@shards256/types";
import { z } from "zod";
import { addressField, bytes32Field, integerField, listField, urlField } from "./fields.ts";
import { checkNetwork, networkFields } from "./network.ts";

const BPS = 10_000;
const MLDSA_44_PUBLIC_KEY = /^0x[\da-fA-F]{2624}$/;

/** Wei or token units, too large for a JavaScript number. */
const amountField = z
  .string()
  .regex(/^[1-9]\d*$/, { error: "must be a positive whole number in the smallest unit" })
  .transform(BigInt);
const shareField = z
  .string()
  .regex(/^\d+$/, { error: "must be a whole number of basis points" })
  .transform(Number)
  .refine((value) => value <= BPS, { error: `must be at most ${BPS}` });

/** Everything contracts/script/Deploy.s.sol reads. There are no defaults: each value is a decision. */
export const deployEnvSchema = z
  .object({
    ...networkFields,
    DEPLOY_RPC_URL: urlField,
    DEPLOYER_PRIVATE_KEY: bytes32Field,

    GOVERNANCE_MULTISIG_ADDRESS: addressField,
    TIMELOCK_DELAY_SECONDS: integerField,
    GUARDIAN_ADDRESS: addressField,
    TREASURY_ADDRESS: addressField,
    ARBITER_ADDRESS: addressField,
    SLASHER_ADDRESS: addressField,
    OPERATOR_APPROVER_ADDRESS: addressField,
    POOL_ACTIVATOR_ADDRESS: addressField,
    RESERVE_ATTESTOR_ADDRESS: addressField,
    BRIDGE_ATTESTOR_ADDRESS: addressField,
    WETH_ADDRESS: addressField,

    STAKING_MINIMUM_WEI: amountField,
    STAKING_UNBONDING_SECONDS: integerField,
    STAKING_CONTEST_SECONDS: integerField,
    STAKING_RESOLUTION_SECONDS: integerField,

    JOB_MINIMUM_PAYMENT_WEI: amountField,
    JOB_EXECUTION_SECONDS: integerField,
    JOB_SETTLEMENT_SECONDS: integerField,
    JOB_DISPUTE_SECONDS: integerField,
    JOB_RESOLUTION_SECONDS: integerField,

    EPOCH_CHALLENGE_SECONDS: integerField,
    EPOCH_ECDSA_SIGNER_ADDRESS: addressField,
    EPOCH_MLDSA_PUBLIC_KEY: z.string().regex(MLDSA_44_PUBLIC_KEY, { error: "must be a 0x ML-DSA-44 public key" }),

    REVENUE_OPERATOR_BPS: shareField,
    REVENUE_HOLDER_BPS: shareField,
    REVENUE_TREASURY_BPS: shareField,

    RESERVE_CHECKPOINT_LIFETIME_SECONDS: integerField,
    BRIDGE_WITHDRAWAL_DELAY_SECONDS: integerField,

    POOL_RUNE_SUPPLY_UNITS: amountField,
    POOL_RUNE_DIVISIBILITY: z.string().regex(/^\d+$/, { error: "must be a whole number" }),
    POOL_VIRTUAL_WETH_WEI: amountField,
    POOL_VIRTUAL_RUNE_UNITS: amountField,
    POOL_FEE_BPS: shareField,
    POOL_MAXIMUM_CURVE_WETH_WEI: amountField,
    POOL_BRIDGE_WITHDRAWAL_LIMIT_UNITS: amountField,
    POOL_BRIDGE_DAILY_LIMIT_UNITS: amountField,
    POOL_TEMPLATES: listField.pipe(
      z
        .array(z.enum(JOB_TEMPLATE_IDS, { error: "contains an unknown job template" }))
        .min(1, { error: "must list at least one job template" }),
    ),
  })
  .superRefine(checkNetwork)
  .superRefine((env, context) => {
    const reject = (key: keyof typeof env, message: string) => context.addIssue({ code: "custom", path: [key], message });

    if (env.REVENUE_OPERATOR_BPS + env.REVENUE_HOLDER_BPS + env.REVENUE_TREASURY_BPS !== BPS) {
      reject("REVENUE_OPERATOR_BPS", `and the holder and treasury shares must add up to ${BPS}`);
    }
    if (env.SLASHER_ADDRESS.toLowerCase() === env.ARBITER_ADDRESS.toLowerCase()) {
      reject("ARBITER_ADDRESS", "must differ from SLASHER_ADDRESS, because the arbiter reviews the slasher");
    }
    if (env.RESERVE_ATTESTOR_ADDRESS.toLowerCase() === env.BRIDGE_ATTESTOR_ADDRESS.toLowerCase()) {
      reject("BRIDGE_ATTESTOR_ADDRESS", "must differ from RESERVE_ATTESTOR_ADDRESS, so one stolen key cannot mint");
    }
    // Otherwise an operator could withdraw the stake before a dispute about its last job ends.
    const jobLifetime =
      env.JOB_EXECUTION_SECONDS + env.JOB_SETTLEMENT_SECONDS + env.JOB_DISPUTE_SECONDS + env.JOB_RESOLUTION_SECONDS;
    if (env.STAKING_UNBONDING_SECONDS <= jobLifetime) {
      reject("STAKING_UNBONDING_SECONDS", `must be longer than all four JOB_*_SECONDS together (${jobLifetime})`);
    }
    if (env.JOB_SETTLEMENT_SECONDS <= env.EPOCH_CHALLENGE_SECONDS) {
      reject("JOB_SETTLEMENT_SECONDS", "must be longer than EPOCH_CHALLENGE_SECONDS");
    }
    if (env.POOL_BRIDGE_WITHDRAWAL_LIMIT_UNITS > env.POOL_BRIDGE_DAILY_LIMIT_UNITS) {
      reject("POOL_BRIDGE_WITHDRAWAL_LIMIT_UNITS", "must not exceed POOL_BRIDGE_DAILY_LIMIT_UNITS");
    }
  });

export type DeployEnv = z.output<typeof deployEnvSchema>;

/** For contracts/script/approve-keys.ts, which confirms the keys of one operator. */
export const approveKeysEnvSchema = z
  .object({
    ...networkFields,
    DEPLOY_RPC_URL: urlField,
    CONTRACT_OPERATOR_REGISTRY_ADDRESS: addressField,
    OPERATOR_APPROVER_ADDRESS: addressField,
    /** SECRET. Only needed to send the approval. Without it, the script prints the call for another signer. */
    OPERATOR_APPROVER_PRIVATE_KEY: bytes32Field.optional(),
  })
  .superRefine(checkNetwork);

export type ApproveKeysEnv = z.output<typeof approveKeysEnvSchema>;
