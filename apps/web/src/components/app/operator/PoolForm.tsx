"use client";

import { poolFactoryAbi } from "@shards256/contracts-sdk";
import type { JobTemplateId } from "@shards256/types";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { decodeEventLog, sha256, stringToHex, zeroHash, type Address, type Hex } from "viem";
import { useAccount, useReadContract, useSignMessage } from "wagmi";
import { operatorCopy } from "@/content/apps";
import { poolTemplates } from "@/content/network";
import { cn } from "@/lib/cn";
import { savePoolMetadata, type PoolMetadataPayload } from "@/lib/pool-metadata";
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
const MAX_LOGO_BYTES = 512 * 1024;
const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);

const templateLabel = (id: JobTemplateId): string => poolTemplates.find((template) => template.label === id)?.value ?? id;

const isValidOptionalUrl = (value: string): boolean => !value.trim() || /^https?:\/\/.+/i.test(value.trim());

/** Asks PoolFactory for a pool and optionally saves launchpad metadata (logo, description, socials). */
export function PoolForm({ factory, templates }: { factory: Address; templates: readonly JobTemplateId[] }) {
  const [values, setValues] = useState<PoolValues>({ poolName: "", runeTicker: "" });
  const [selected, setSelected] = useState<JobTemplateId | null>(null);
  const [description, setDescription] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [xUrl, setXUrl] = useState("");
  const [telegramUrl, setTelegramUrl] = useState("");
  const [discordUrl, setDiscordUrl] = useState("");
  const [logoMime, setLogoMime] = useState<"image/png" | "image/jpeg" | "image/webp" | null>(null);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [metaStatus, setMetaStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [touched, setTouched] = useState(false);

  const logoInputId = useId();
  const savedForTx = useRef<string | null>(null);
  const { address } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const action = useLaunchAction();

  const template = selected ?? templates[0];
  const errors = validatePool(values);
  const urlErrors = {
    websiteUrl: !isValidOptionalUrl(websiteUrl),
    xUrl: !isValidOptionalUrl(xUrl),
    telegramUrl: !isValidOptionalUrl(telegramUrl),
    discordUrl: !isValidOptionalUrl(discordUrl),
  };
  const hasUrlError = Object.values(urlErrors).some(Boolean);

  const { data: tickerOwner } = useReadContract({
    address: factory,
    abi: poolFactoryAbi,
    functionName: "poolByTicker",
    args: [sha256(stringToHex(values.runeTicker))],
    query: { enabled: !errors.runeTicker && action.state === "idle" },
  });
  const tickerTaken = tickerOwner !== undefined && tickerOwner !== zeroHash;

  const hasMetadata = Boolean(
    description.trim() || websiteUrl.trim() || xUrl.trim() || telegramUrl.trim() || discordUrl.trim() || (logoMime && logoBase64),
  );

  useEffect(() => {
    if (action.state !== "success" || !action.receipt || !action.hash || !hasMetadata || !address) return;
    if (savedForTx.current === action.hash) return;
    savedForTx.current = action.hash;

    let poolId: Hex | null = null;
    for (const log of action.receipt.logs) {
      try {
        const decoded = decodeEventLog({ abi: poolFactoryAbi, data: log.data, topics: log.topics });
        if (decoded.eventName === "PoolRequested") {
          poolId = decoded.args.poolId;
          break;
        }
      } catch {
        // Ignore logs from other contracts.
      }
    }
    if (!poolId) return;

    const payload: PoolMetadataPayload = {
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(websiteUrl.trim() ? { websiteUrl: websiteUrl.trim() } : {}),
      ...(xUrl.trim() ? { xUrl: xUrl.trim() } : {}),
      ...(telegramUrl.trim() ? { telegramUrl: telegramUrl.trim() } : {}),
      ...(discordUrl.trim() ? { discordUrl: discordUrl.trim() } : {}),
      ...(logoMime && logoBase64 ? { logoMime, logoBase64 } : {}),
    };

    setMetaStatus("saving");
    void savePoolMetadata(poolId, payload, (message) => signMessageAsync({ account: address, message }))
      .then(() => setMetaStatus("saved"))
      .catch(() => setMetaStatus("error"));
  }, [action.state, action.receipt, action.hash, hasMetadata, address, description, websiteUrl, xUrl, telegramUrl, discordUrl, logoMime, logoBase64, signMessageAsync]);

  const handleLogoFile = async (file: File | undefined) => {
    if (!file) return;
    if (!ALLOWED_MIME.has(file.type)) {
      setLogoError("Please choose a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoError("Logo image must be 512 KB or smaller.");
      return;
    }
    setLogoError(null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const b64 = btoa(binary);
    setLogoMime(file.type as "image/png" | "image/jpeg" | "image/webp");
    setLogoBase64(b64);
    setLogoPreview(`data:${file.type};base64,${b64}`);
  };

  const clearLogo = () => {
    setLogoMime(null);
    setLogoBase64(null);
    setLogoPreview(null);
    setLogoError(null);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length > 0 || tickerTaken || !template || hasUrlError || logoError) return;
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
              placeholder="Shards Testnet Alpha"
              maxBytes={64}
              value={values.poolName}
              error={touched ? errors.poolName : undefined}
              onChange={(poolName) => setValues((current) => ({ ...current, poolName }))}
            />
            <TextField
              mono
              label={copy.fields.runeTicker}
              placeholder="SHARDSALPHATEST"
              hint={copy.tickerHint}
              value={values.runeTicker}
              error={tickerTaken ? "tickerTaken" : touched ? errors.runeTicker : undefined}
              onChange={(ticker) => setValues((current) => ({ ...current, runeTicker: ticker.trim().toUpperCase() }))}
            />

            <div className={cn(controls.field, styles.wide)}>
              <span className={controls.label}>Pool logo (optional)</span>
              <div className={styles.logoRow}>
                {logoPreview && <img src={logoPreview} alt="Pool logo preview" className={styles.logoPreview} />}
                <label htmlFor={logoInputId} className={cn(controls.button, controls.secondary)}>
                  {logoPreview ? "Change logo" : "Upload logo"}
                </label>
                {logoPreview && (
                  <button type="button" className={cn(controls.button, controls.secondary)} onClick={clearLogo}>
                    Remove
                  </button>
                )}
                <span className={cn(controls.hint, logoError && controls.error)} role={logoError ? "alert" : undefined}>
                  {logoError ?? "PNG, JPEG, or WebP up to 512 KB"}
                </span>
              </div>
              <input
                id={logoInputId}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(event) => void handleLogoFile(event.target.files?.[0])}
              />
            </div>

            <label className={cn(controls.field, styles.wide)}>
              <span className={controls.label}>Description (optional)</span>
              <textarea
                className={cn(controls.input, controls.textarea)}
                rows={3}
                maxLength={500}
                placeholder="Describe the GPU cluster, supported models, and workload focus..."
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
              <span className={controls.hint}>{description.trim().length} / 500 characters</span>
            </label>

            <TextField
              label="Website (optional)"
              placeholder="https://example.com"
              value={websiteUrl}
              hint={touched && urlErrors.websiteUrl ? undefined : "https://..."}
              error={touched && urlErrors.websiteUrl ? "tooLong" : undefined}
              onChange={setWebsiteUrl}
            />
            <TextField
              label="X / Twitter (optional)"
              placeholder="https://x.com/yourhandle"
              value={xUrl}
              hint="https://x.com/..."
              onChange={setXUrl}
            />
            <TextField
              label="Telegram (optional)"
              placeholder="https://t.me/yourchannel"
              value={telegramUrl}
              hint="https://t.me/..."
              onChange={setTelegramUrl}
            />
            <TextField
              label="Discord (optional)"
              placeholder="https://discord.gg/yourinvite"
              value={discordUrl}
              hint="https://discord.gg/..."
              onChange={setDiscordUrl}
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
          {metaStatus === "saving" && <p className={controls.note}>Confirm in your wallet to save pool logo and details...</p>}
          {metaStatus === "saved" && <p className={controls.note}>Pool logo and details saved.</p>}
          {metaStatus === "error" && <p className={cn(controls.note, controls.error)}>Could not save pool logo and details.</p>}
        </form>
      )}
    </Panel>
  );
}
