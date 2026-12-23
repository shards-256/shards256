"use client";

import { exportResultKey, generateEncryptionKeyPair, MIN_PASSPHRASE_LENGTH, sha256Hex } from "@shards256/crypto";
import { useState } from "react";
import type { Hex } from "viem";
import { submitCopy } from "@/content/apps";
import { cn } from "@/lib/cn";
import { downloadJson } from "@/lib/dom";
import controls from "../controls.module.css";
import styles from "./SubmitJob.module.css";

const copy = submitCopy.resultKey;

/**
 * Creates the key pair results are encrypted to and downloads it, encrypted with a passphrase. The secret
 * key never stays in the page. The public key is passed on only after the user confirms the file is saved.
 */
export function ResultKeyField({ onChange }: { onChange: (publicKey: Hex | null) => void }) {
  const [passphrase, setPassphrase] = useState("");
  const [repeated, setRepeated] = useState("");
  const [status, setStatus] = useState<"idle" | "creating" | "failed">("idle");
  const [publicKey, setPublicKey] = useState<Hex | null>(null);

  const mismatch = repeated !== "" && repeated !== passphrase;
  const canCreate = passphrase.length >= MIN_PASSPHRASE_LENGTH && repeated === passphrase && status !== "creating";

  const create = async () => {
    setStatus("creating");
    const keyPair = generateEncryptionKeyPair();
    try {
      downloadJson(copy.fileName(sha256Hex(keyPair.publicKey)), await exportResultKey(keyPair, passphrase));
      setPublicKey(keyPair.publicKey);
      setPassphrase("");
      setRepeated("");
      setStatus("idle");
    } catch {
      setStatus("failed");
    } finally {
      keyPair.secretKey.fill(0);
    }
  };

  return (
    <div className={controls.field} role="group" aria-label={copy.label}>
      <span className={controls.label}>{copy.label}</span>
      <span className={controls.hint}>{copy.hint}</span>
      {publicKey ? (
        <label className={styles.confirm}>
          <input type="checkbox" onChange={(event) => onChange(event.target.checked ? publicKey : null)} />
          <span>{copy.confirm}</span>
        </label>
      ) : (
        <>
          <input
            className={controls.input}
            type="password"
            autoComplete="new-password"
            aria-label={copy.passphrase(MIN_PASSPHRASE_LENGTH)}
            placeholder={copy.passphrase(MIN_PASSPHRASE_LENGTH)}
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
          />
          <input
            className={controls.input}
            type="password"
            autoComplete="new-password"
            aria-label={copy.repeat}
            aria-invalid={mismatch}
            placeholder={copy.repeat}
            value={repeated}
            onChange={(event) => setRepeated(event.target.value)}
          />
          {(mismatch || status === "failed") && (
            <p className={controls.error} role="alert">
              {mismatch ? copy.mismatch : copy.failed}
            </p>
          )}
          <button type="button" className={cn(controls.button, controls.secondary, controls.start)} disabled={!canCreate} onClick={() => void create()}>
            {status === "creating" ? copy.creating : copy.create}
          </button>
        </>
      )}
    </div>
  );
}
