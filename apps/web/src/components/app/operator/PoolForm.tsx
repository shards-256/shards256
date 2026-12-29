"use client";

import { poolFactoryAbi } from "@shards256/contracts-sdk";
import type { JobTemplateId } from "@shards256/types";
import { useState, type FormEvent } from "react";
import { sha256, stringToHex, zeroHash, type Address } from "viem";
import { useReadContract } from "wagmi";
import { operatorCopy } from "@/content/apps";
import { poolTemplates } from "@/content/network";
import { cn } from "@/lib/cn";
import { ActionButton } from "../ActionButton";
import { ActionResult } from "../ActionResult";
import { Panel } from "../Panel";
import controls from "../controls.module.css";
import styles from "./Operator.module.css";
import { TextField } from "./TextField";
import { useLaunchAction } from "./useLaunchAction";
import { templateBytes } from "./useLaunchState";
import { validatePool, type PoolValues } from "./validation";

const { pool: copy } = operatorCopy;

const templateLabel = (id: JobTemplateId): string => poolTemplates.find((template) => template.label === id)?.value ?? id;

/** Asks PoolFactory for a pool. The curve opens later, once the Rune is etched and its reserve attested. */
export function PoolForm({ factory, templates }: { factory: Address; templates: readonly JobTemplateId[] }) {
  const [values, setValues] = useState<PoolValues>({ poolName: "", runeTicker: "" });
  const [selected, setSelected] = useState<JobTemplateId | null>(null);
  const [touched, setTouched] = useState(false);
  const action = useLaunchAction();

  const template = selected ?? templates[0];
  const errors = validatePool(values);
  const { data: tickerOwner } = useReadContract({
    address: factory,
    abi: poolFactoryAbi,
    functionName: "poolByTicker",
    args: [sha256(stringToHex(values.runeTicker))],
    query: { enabled: !errors.runeTicker && action.state === "idle" },
  });
  const tickerTaken = tickerOwner !== undefined && tickerOwner !== zeroHash;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length > 0 || tickerTaken || !template) return;
    action.writeContract({
      address: factory,
      abi: poolFactoryAbi,
      functionName: "createPool",
      args: [values.poolName.trim(), values.runeTicker, templateBytes(template)],
    });
  };

  return (
    <Panel title={copy.title} description={copy.body}>
      {templates.length === 0 ? (
        <p className={controls.note}>{copy.noTemplates}</p>
      ) : (
        <form className={controls.stack} onSubmit={onSubmit} noValidate>
          <fieldset className={styles.grid} disabled={action.state === "signing" || action.state === "confirming"}>
            <TextField
              label={copy.fields.poolName}
              value={values.poolName}
              error={touched ? errors.poolName : undefined}
              onChange={(poolName) => setValues((current) => ({ ...current, poolName }))}
            />
            <TextField
              mono
              label={copy.fields.runeTicker}
              hint={copy.tickerHint}
              value={values.runeTicker}
              error={tickerTaken ? "tickerTaken" : touched ? errors.runeTicker : undefined}
              onChange={(ticker) => setValues((current) => ({ ...current, runeTicker: ticker.trim().toUpperCase() }))}
            />
            <div className={cn(controls.field, styles.wide)}>
              <span className={controls.label}>{copy.fields.template}</span>
              <div className={controls.chips} role="group" aria-label={copy.fields.template}>
                {templates.map((id) => (
                  <button key={id} type="button" className={controls.chip} aria-pressed={template === id} onClick={() => setSelected(id)}>
                    {templateLabel(id)}
                  </button>
                ))}
              </div>
            </div>
          </fieldset>
          <ActionButton state={action.state} label={copy.submit} />
          <ActionResult state={action.state} hash={action.hash} errorMessage={action.errorMessage} />
        </form>
      )}
    </Panel>
  );
}
