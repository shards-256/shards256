"use client";

import { operatorRegistryAbi } from "@shards256/contracts-sdk";
import { hashKeySet } from "@shards256/crypto";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Address, Hex } from "viem";
import { docsChapterPath } from "@/config/routes";
import { operatorCopy } from "@/content/apps";
import { cn } from "@/lib/cn";
import { ActionButton } from "../ActionButton";
import { ActionResult } from "../ActionResult";
import { Panel } from "../Panel";
import controls from "../controls.module.css";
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
  registry: Address;
  approvedKeySet: Hex | null;
  /** A registered operator replaces its node keys. The profile stays as it is. */
  rotation?: boolean;
}

export function RegisterForm({ registry, approvedKeySet, rotation = false }: RegisterFormProps) {
  const [values, setValues] = useState(EMPTY);
  const [touched, setTouched] = useState(false);
  const [otherKeys, setOtherKeys] = useState(false);
  const action = useLaunchAction();
  const errors: FieldErrors<FormValues> = { ...validateKeys(values), ...(rotation ? {} : validateProfile(values)) };
  const text = rotation ? operatorCopy.rotate : copy;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length > 0) return;
    const ecdsaKey = values.ecdsaKey.trim() as Hex;
    const mldsaHash = values.mldsaHash.trim() as Hex;
    const mlkemHash = values.mlkemHash.trim() as Hex;
    const attestation = values.attestation.trim() as Hex;
    const approved =
      hashKeySet({ ecdsaPublicKey: ecdsaKey, mldsaKeyHash: mldsaHash, mlkemKeyHash: mlkemHash, attestation }) === approvedKeySet;
    setOtherKeys(!approved);
    if (!approved) return;
    const contract = { address: registry, abi: operatorRegistryAbi } as const;
    if (rotation) {
      action.writeContract({ ...contract, functionName: "rotateKeys", args: [ecdsaKey, mldsaHash, mlkemHash, attestation] });
    } else {
      action.writeContract({
        ...contract,
        functionName: "registerOperator",
        args: [values.gpu.trim(), values.region.trim(), ecdsaKey, mldsaHash, mlkemHash, attestation],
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
      {approvedKeySet ? (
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
          {otherKeys && (
            <p className={cn(controls.note, controls.error)} role="alert">
              {copy.otherKeys}
            </p>
          )}
          <ActionButton state={action.state} label={text.submit} />
          <ActionResult state={action.state} hash={action.hash} />
        </form>
      ) : (
        <p className={controls.note}>{copy.notApproved}</p>
      )}
    </Panel>
  );
}
