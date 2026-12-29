"use client";

import { operatorRegistryAbi } from "@shards256/contracts-sdk";
import {
  generateNodeSecrets,
  hashKeySet,
  hashRegistration,
  nodePublicKeys,
  nodeSigningKey,
  signHybrid,
  statementWithoutTee,
} from "@shards256/crypto";
import type { NodeRegistration } from "@shards256/types";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { isAddressEqual, type Address, type Hex } from "viem";
import { networkConfig } from "@/config/network";
import { docsChapterPath } from "@/config/routes";
import { operatorCopy } from "@/content/apps";
import { cn } from "@/lib/cn";
import { readRegistration, registrationKeys } from "@/lib/registration";
import { ActionButton } from "../ActionButton";
import { ActionResult } from "../ActionResult";
import { Panel } from "../Panel";
import controls from "../controls.module.css";
import { ApprovalRequestForm } from "./ApprovalRequestForm";
import styles from "./Operator.module.css";
import { TextField } from "./TextField";
import { useLaunchAction } from "./useLaunchAction";
import {
  MAX_GPU_BYTES,
  MAX_REGION_BYTES,
  validateKeys,
  validateProfile,
  type FieldErrors,
  type KeyValues,
  type ProfileValues,
} from "./validation";

const { fields, hexHint, ...copy } = operatorCopy.register;

type FormValues = ProfileValues & KeyValues;

const EMPTY: FormValues = { gpu: "", region: "", ecdsaKey: "", mldsaHash: "", mlkemHash: "", attestation: "" };

interface FieldRow {
  name: keyof FormValues;
  mono?: boolean;
  placeholder?: string;
  hint?: string;
  options?: readonly string[];
  maxBytes?: number;
}

const GPU_OPTIONS = [
  "1x RTX 4090 24GB",
  "2x RTX 4090 24GB",
  "1x A100 80GB",
  "4x A100 80GB",
  "8x A100 80GB",
  "1x H100 80GB",
  "4x H100 80GB",
  "8x H100 80GB",
  "8x H200 141GB",
  "8x B200 192GB",
] as const;

const REGION_OPTIONS = ["us-east", "us-west", "eu-west", "eu-central", "ap-southeast", "ap-northeast"] as const;

const PROFILE_ROWS: readonly FieldRow[] = [
  { name: "gpu", placeholder: fields.gpuPlaceholder, options: GPU_OPTIONS, maxBytes: MAX_GPU_BYTES, hint: "Select or type" },
  { name: "region", placeholder: fields.regionPlaceholder, options: REGION_OPTIONS, maxBytes: MAX_REGION_BYTES, hint: "Select or type" },
];
const KEY_ROWS: readonly FieldRow[] = [
  { name: "ecdsaKey", mono: true, hint: hexHint },
  { name: "mldsaHash", mono: true, hint: hexHint },
  { name: "mlkemHash", mono: true, hint: hexHint },
  { name: "attestation", mono: true, hint: hexHint },
];

interface RegisterFormProps {
  account: Address;
  registry: Address;
  approvedKeySet: Hex | null;
  /** A registered operator replaces its node keys. The profile stays as it is. */
  rotation?: boolean;
}

/** Fills in the keys from the registration file of the node, asks for their approval on testnet, and then registers them. */
export function RegisterForm({ account, registry, approvedKeySet, rotation = false }: RegisterFormProps) {
  const [values, setValues] = useState(EMPTY);
  const [touched, setTouched] = useState(false);
  const [registration, setRegistration] = useState<NodeRegistration | null>(null);
  const [generated, setGenerated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [fileError, setFileError] = useState<"invalidFile" | "otherWallet" | null>(null);
  const fileInputId = useId();
  const action = useLaunchAction();
  const errors: FieldErrors<FormValues> = { ...validateKeys(values), ...(rotation ? {} : validateProfile(values)) };
  const text = rotation ? operatorCopy.rotate : copy;
  const keysComplete = Object.keys(validateKeys(values)).length === 0;
  const keys = {
    ecdsaPublicKey: values.ecdsaKey.trim() as Hex,
    mldsaKeyHash: values.mldsaHash.trim() as Hex,
    mlkemKeyHash: values.mlkemHash.trim() as Hex,
    attestation: values.attestation.trim() as Hex,
  };
  const otherKeys = keysComplete && hashKeySet(keys) !== approvedKeySet;
  const canRequest = networkConfig.selfServiceApproval && registration !== null && otherKeys;

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    const content = await readRegistration(file);
    const error = !content ? "invalidFile" : isAddressEqual(content.operator, account) ? null : "otherWallet";
    setFileError(error);
    setGenerated(false);
    setRegistration(error ? null : content);
    if (content && !error) setValues((current) => ({ ...current, ...registrationKeys(content) }));
  };

  const generateTestnetKeys = async () => {
    if (!networkConfig.selfServiceApproval || generating) return;
    setGenerating(true);
    setFileError(null);
    try {
      const secrets = generateNodeSecrets();
      const publicKeys = nodePublicKeys(secrets);
      const identity = {
        chainId: networkConfig.chain.id,
        operatorRegistry: registry,
        operator: account,
        ...publicKeys,
      };
      const body = { ...identity, attestation: statementWithoutTee(identity) };
      const content: NodeRegistration = {
        format: "shards256-node-registration",
        version: 1,
        ...body,
        signature: await signHybrid(hashRegistration(body), nodeSigningKey(secrets)),
      };
      setRegistration(content);
      setGenerated(true);
      setValues((current) => ({ ...current, ...registrationKeys(content) }));
    } finally {
      setGenerating(false);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length > 0 || otherKeys) return;
    const { ecdsaPublicKey, mldsaKeyHash, mlkemKeyHash, attestation } = keys;
    const contract = { address: registry, abi: operatorRegistryAbi } as const;
    if (rotation) {
      action.writeContract({ ...contract, functionName: "rotateKeys", args: [ecdsaPublicKey, mldsaKeyHash, mlkemKeyHash, attestation] });
    } else {
      action.writeContract({
        ...contract,
        functionName: "registerOperator",
        args: [values.gpu.trim(), values.region.trim(), ecdsaPublicKey, mldsaKeyHash, mlkemKeyHash, attestation],
      });
    }
  };

  return (
    <Panel
      title={text.title}
      description={text.body}
      actions={
        <Link href={docsChapterPath("operators")} className={cn(controls.button, controls.secondary)}>
          {copy.guide}
        </Link>
      }
    >
      <div className={controls.stack}>
        {(approvedKeySet || networkConfig.selfServiceApproval) && (
          <div className={controls.field}>
            <span className={controls.label}>{copy.file.label}</span>
            <div className={controls.row}>
              <label htmlFor={fileInputId} className={cn(controls.button, controls.secondary)}>
                {copy.file.choose}
              </label>
              {networkConfig.selfServiceApproval && (
                <button
                  type="button"
                  className={cn(controls.button, controls.secondary)}
                  disabled={generating}
                  onClick={() => void generateTestnetKeys()}
                >
                  {generating && <span className={styles.spinner} aria-hidden="true" />}
                  {generating ? copy.file.generating : copy.file.generateTestnet}
                </button>
              )}
              <span className={cn(controls.hint, fileError && controls.error)} role={fileError ? "alert" : undefined}>
                {fileError ? copy.file[fileError] : generated ? copy.file.generated : registration ? copy.file.loaded : copy.file.hint}
              </span>
            </div>
            {generating && (
              <div className={styles.progressBox} role="status" aria-live="polite">
                <div className={styles.progressHeader}>
                  <span className={styles.spinner} aria-hidden="true" />
                  <span>Step 1/3 · Generating post-quantum keys...</span>
                </div>
                <div className={styles.progressTrack}>
                  <div className={styles.progressFill} style={{ width: "33%" }} />
                </div>
              </div>
            )}
            <input
              id={fileInputId}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => void loadFile(event.target.files?.[0])}
            />
          </div>
        )}
        {canRequest && <ApprovalRequestForm key={hashKeySet(keys)} account={account} registration={registration} autoStart={generated} />}
        {approvedKeySet && !canRequest && (
          <form className={controls.stack} onSubmit={onSubmit} noValidate>
            <fieldset className={styles.grid} disabled={action.state === "signing" || action.state === "confirming"}>
              {(rotation ? KEY_ROWS : [...PROFILE_ROWS, ...KEY_ROWS]).map(({ name, ...row }) => (
                <TextField
                  key={name}
                  {...row}
                  label={fields[name]}
                  value={values[name]}
                  error={touched ? errors[name] : undefined}
                  onChange={(value) => setValues((current) => ({ ...current, [name]: value }))}
                />
              ))}
            </fieldset>
            {touched && otherKeys && (
              <p className={cn(controls.note, controls.error)} role="alert">
                {copy.otherKeys}
              </p>
            )}
            <ActionButton state={action.state} label={text.submit} />
            <ActionResult state={action.state} hash={action.hash} errorMessage={action.errorMessage} />
          </form>
        )}
        {!approvedKeySet && !networkConfig.selfServiceApproval && <p className={controls.note}>{copy.notApproved}</p>}
      </div>
    </Panel>
  );
}
