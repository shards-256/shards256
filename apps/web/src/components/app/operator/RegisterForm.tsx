"use client";

import { operatorRegistryAbi } from "@shards256/contracts-sdk";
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
import { hashKeySet, validateRegistration, type RegisterValues } from "./validation";

const { fields, hexHint, ...copy } = operatorCopy.register;

const EMPTY: RegisterValues = { gpu: "", region: "", ecdsaKey: "", mldsaHash: "", mlkemHash: "", attestation: "" };

const FIELD_ROWS: ReadonlyArray<{ name: keyof RegisterValues; mono?: boolean; placeholder?: string; hint?: string }> = [
  { name: "gpu", placeholder: fields.gpuPlaceholder },
  { name: "region", placeholder: fields.regionPlaceholder },
  { name: "ecdsaKey", mono: true, hint: hexHint },
  { name: "mldsaHash", mono: true, hint: hexHint },
  { name: "mlkemHash", mono: true, hint: hexHint },
  { name: "attestation", mono: true, hint: hexHint },
];

export function RegisterForm({ registry, approvedKeySet }: { registry: Address; approvedKeySet: Hex | null }) {
  const [values, setValues] = useState(EMPTY);
  const [touched, setTouched] = useState(false);
  const [otherKeys, setOtherKeys] = useState(false);
  const action = useLaunchAction();
  const errors = validateRegistration(values);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length > 0) return;
    const keys = {
      ecdsaKey: values.ecdsaKey.trim() as Hex,
      mldsaHash: values.mldsaHash.trim() as Hex,
      mlkemHash: values.mlkemHash.trim() as Hex,
      attestation: values.attestation.trim() as Hex,
    };
    const approved = hashKeySet(keys) === approvedKeySet;
    setOtherKeys(!approved);
    if (!approved) return;
    action.writeContract({
      address: registry,
      abi: operatorRegistryAbi,
      functionName: "registerOperator",
      args: [values.gpu.trim(), values.region.trim(), keys.ecdsaKey, keys.mldsaHash, keys.mlkemHash, keys.attestation],
    });
  };

  return (
    <Panel
      title={copy.title}
      description={copy.body}
      actions={
        <Link href={docsChapterPath("operators")} className={cn(controls.button, controls.secondary)}>
          {copy.guide}
        </Link>
      }
    >
      {approvedKeySet ? (
        <form className={controls.stack} onSubmit={onSubmit} noValidate>
          <fieldset className={styles.grid} disabled={action.state === "signing" || action.state === "confirming"}>
            {FIELD_ROWS.map(({ name, ...row }) => (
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
          <ActionButton state={action.state} label={copy.submit} />
          <ActionResult state={action.state} hash={action.hash} />
        </form>
      ) : (
        <p className={controls.note}>{copy.notApproved}</p>
      )}
    </Panel>
  );
}
