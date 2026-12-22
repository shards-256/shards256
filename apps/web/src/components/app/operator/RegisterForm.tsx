"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { stringToHex, type Hex } from "viem";
import { contractAddresses } from "@/config/network";
import { docsChapterPath } from "@/config/routes";
import { operatorCopy } from "@/content/apps";
import { poolTemplates } from "@/content/network";
import { operatorRegistryAbi, poolFactoryAbi } from "@/lib/contracts/abis";
import { useContractAction, type ActionState } from "@/lib/contracts/useContractAction";
import { cn } from "@/lib/cn";
import { Panel } from "../Panel";
import controls from "../controls.module.css";
import { validateRegistration, type RegisterValues } from "./validation";
import styles from "./Operator.module.css";

const BYTES32 = 32;
const { fields } = operatorCopy.register;

const EMPTY: RegisterValues = {
  gpu: "",
  region: "",
  ecdsaKey: "",
  mldsaHash: "",
  mlkemHash: "",
  attestation: "",
  poolName: "",
  runeTicker: "",
  template: poolTemplates[0].label,
};

type TextField = Exclude<keyof RegisterValues, "template">;

const FIELD_ROWS: ReadonlyArray<{ name: TextField; mono?: boolean; placeholder?: string; hint?: string }> = [
  { name: "gpu", placeholder: fields.gpuPlaceholder },
  { name: "region", placeholder: fields.regionPlaceholder },
  { name: "ecdsaKey", mono: true, hint: operatorCopy.register.hexHint },
  { name: "mldsaHash", mono: true, hint: operatorCopy.register.hexHint },
  { name: "mlkemHash", mono: true, hint: operatorCopy.register.hexHint },
  { name: "attestation", mono: true, hint: operatorCopy.register.hexHint },
  { name: "poolName" },
  { name: "runeTicker", mono: true, hint: operatorCopy.register.tickerHint },
];

export interface RegistrationProgress {
  register: ActionState;
  createPool: ActionState;
  registerHash?: Hex;
  createPoolHash?: Hex;
}

/** Registers the operator, then creates the pool, as two wallet confirmations in a row. */
export function RegisterForm({ onProgress }: { onProgress: (progress: RegistrationProgress) => void }) {
  const [values, setValues] = useState<RegisterValues>(EMPTY);
  const [touched, setTouched] = useState(false);
  const register = useContractAction();
  const createPool = useContractAction();
  const errors = validateRegistration(values);
  const busy = register.state !== "idle" && register.state !== "rejected" && register.state !== "error";

  const registry = contractAddresses.operatorRegistry;
  const factory = contractAddresses.poolFactory;
  const { writeContract: writeCreatePool, state: createPoolState } = createPool;

  // Second transaction starts as soon as the first is confirmed.
  useEffect(() => {
    if (register.state === "success" && createPoolState === "idle" && factory) {
      writeCreatePool({
        address: factory,
        abi: poolFactoryAbi,
        functionName: "createPool",
        args: [values.poolName.trim(), values.runeTicker.trim(), stringToHex(values.template, { size: BYTES32 })],
      });
    }
  }, [register.state, createPoolState, factory, writeCreatePool, values.poolName, values.runeTicker, values.template]);

  useEffect(() => {
    onProgress({ register: register.state, createPool: createPool.state, registerHash: register.hash, createPoolHash: createPool.hash });
  }, [onProgress, register.state, createPool.state, register.hash, createPool.hash]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length > 0 || !registry) return;
    register.writeContract({
      address: registry,
      abi: operatorRegistryAbi,
      functionName: "registerOperator",
      args: [
        values.gpu.trim(),
        values.region.trim(),
        values.ecdsaKey.trim() as Hex,
        values.mldsaHash.trim() as Hex,
        values.mlkemHash.trim() as Hex,
        values.attestation.trim() as Hex,
      ],
    });
  };

  const update = (name: keyof RegisterValues, value: string) => setValues((current) => ({ ...current, [name]: value }));

  return (
    <Panel
      title={operatorCopy.register.title}
      description={operatorCopy.register.body}
      actions={
        <Link href={`${docsChapterPath("operators")}#node-agent`} className={cn(controls.button, controls.secondary)}>
          {operatorCopy.register.agentGuide}
        </Link>
      }
    >
      <form className={controls.stack} onSubmit={onSubmit} noValidate>
        <fieldset className={styles.grid} disabled={busy}>
          {FIELD_ROWS.map((row) => {
            const error = touched ? errors[row.name] : undefined;
            const errorId = `${row.name}-error`;
            return (
              <label key={row.name} className={controls.field}>
                <span className={controls.label}>{fields[row.name]}</span>
                <input
                  className={cn(controls.input, row.mono && controls.mono)}
                  value={values[row.name]}
                  placeholder={row.placeholder}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? errorId : undefined}
                  onChange={(event) => update(row.name, row.name === "runeTicker" ? event.target.value.toUpperCase() : event.target.value)}
                />
                {error ? (
                  <span id={errorId} className={controls.error}>
                    {operatorCopy.errors[error]}
                  </span>
                ) : (
                  row.hint && <span className={controls.hint}>{row.hint}</span>
                )}
              </label>
            );
          })}

          <div className={cn(controls.field, styles.wide)}>
            <span className={controls.label}>{fields.template}</span>
            <div className={controls.chips} role="group" aria-label={fields.template}>
              {poolTemplates.map((option) => (
                <button key={option.label} type="button" className={controls.chip} aria-pressed={values.template === option.label} onClick={() => update("template", option.label)}>
                  {option.value}
                </button>
              ))}
            </div>
          </div>
        </fieldset>

        {!busy && (
          <button type="submit" className={cn(controls.button, controls.start)}>
            {operatorCopy.register.submit}
          </button>
        )}
      </form>
    </Panel>
  );
}
