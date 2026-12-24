"use client";

import { operatorRegistryAbi } from "@shards256/contracts-sdk";
import { hashKeySet } from "@shards256/crypto";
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
import { validateKeys, validateProfile, type FieldErrors, type KeyValues, type ProfileValues } from "./validation";

const { fields, hexHint, ...copy } = operatorCopy.register;

type FormValues = ProfileValues & KeyValues;

const EMPTY: FormValues = { gpu: "", region: "", ecdsaKey: "", mldsaHash: "", mlkemHash: "", attestation: "" };

interface FieldRow {
  name: keyof FormValues;
  mono?: boolean;
  placeholder?: string;
  hint?: string;
}

const PROFILE_ROWS: readonly FieldRow[] = [
  { name: "gpu", placeholder: fields.gpuPlaceholder },
  { name: "region", placeholder: fields.regionPlaceholder },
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
    setRegistration(error ? null : content);
    if (content && !error) setValues((current) => ({ ...current, ...registrationKeys(content) }));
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
              <span className={cn(controls.hint, fileError && controls.error)} role={fileError ? "alert" : undefined}>
                {fileError ? copy.file[fileError] : registration ? copy.file.loaded : copy.file.hint}
              </span>
            </div>
            <input
              id={fileInputId}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => void loadFile(event.target.files?.[0])}
            />
          </div>
        )}
        {canRequest && <ApprovalRequestForm key={hashKeySet(keys)} account={account} registration={registration} />}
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
            <ActionResult state={action.state} hash={action.hash} />
          </form>
        )}
        {!approvedKeySet && !networkConfig.selfServiceApproval && <p className={controls.note}>{copy.notApproved}</p>}
      </div>
    </Panel>
  );
}
