"use client";

import { useState } from "react";
import type { OperatorStatus } from "@shards256/types";
import { bitcoinTxUrl, networkConfig } from "@/config/network";
import { operatorCopy } from "@/content/apps";
import {
  availableBitcoinWallets,
  connectBitcoinWallet,
  reportEtchCommit,
  sendBitcoinEtchFee,
  type BitcoinWalletKind,
  type ConnectedBitcoinWallet,
} from "@/lib/bitcoin/wallet";
import { shortAddress } from "@/lib/format";
import { completedThrough, stepStates } from "@/lib/indexer/stages";
import { Panel } from "../Panel";
import { ProgressSteps } from "../ProgressSteps";
import controls from "../controls.module.css";
import styles from "./Operator.module.css";

const STEPS = ["register", "stake", "createPool", "commit", "reveal", "live"] as const;
export type LaunchStep = (typeof STEPS)[number];

/** Last finished step per stage of the Bitcoin etch, which only the API knows. */
const ETCH_STEP: Partial<Record<OperatorStatus["stage"], LaunchStep>> = { pool_reveal: "commit", live: "live" };

interface LaunchTrackerProps {
  /** Last step that the contracts show as finished, or null when there is none. */
  completed: LaunchStep | null;
  /** Null until the API has indexed the operator. */
  record: OperatorStatus | null;
}

function launchProgressPercent(
  states: Record<LaunchStep, "pending" | "active" | "done" | "error">,
  record: OperatorStatus | null,
): number {
  const doneCount = STEPS.filter((id) => states[id] === "done").length;
  const stepUnit = 100 / STEPS.length;
  let extra = 0;
  if ((states.commit === "active" && record?.etchCommitTx) || (states.reveal === "active" && record?.etchRevealTx)) {
    const ratio = Math.min(record.confirmations, networkConfig.bitcoinConfirmations) / networkConfig.bitcoinConfirmations;
    extra = stepUnit * ratio;
  }
  return Math.min(100, Math.round(doneCount * stepUnit + extra));
}

/** Pool launch: three wallet transactions, then the Bitcoin etch, tracked through the API. */
export function LaunchTracker({ completed, record }: LaunchTrackerProps) {
  const requested = completed === "createPool";
  const failed = requested && record?.stage === "failed";
  const etched = (requested && record && ETCH_STEP[record.stage]) || completed;
  const states = stepStates(STEPS, completedThrough(STEPS, etched), failed);
  const percent = launchProgressPercent(states, record);
  const link = (txid: string | null | undefined) => (requested && txid ? { label: shortAddress(txid), href: bitcoinTxUrl(txid) } : undefined);

  const stepPercent = (txid: string | null | undefined): number =>
    record && txid ? Math.min(100, Math.round((record.confirmations / Math.max(1, networkConfig.bitcoinConfirmations)) * 100)) : 0;

  const etchDetail = (txid: string | null | undefined): string =>
    record && txid ? operatorCopy.confirmations(stepPercent(txid)) : operatorCopy.waitingForEtch;

  const [btcWallet, setBtcWallet] = useState<ConnectedBitcoinWallet | null>(null);
  const [btcBusy, setBtcBusy] = useState(false);
  const [btcError, setBtcError] = useState<string | null>(null);
  const [sentCommitTxid, setSentCommitTxid] = useState<string | null>(null);
  const [copiedAddress, setCopiedAddress] = useState(false);

  const needsFunding =
    requested &&
    !failed &&
    record?.stage === "pool_commit" &&
    !record.etchCommitTx &&
    !sentCommitTxid &&
    Boolean(record.etchCommitAddress && record.etchRequiredSats);

  const commitTxidShown = record?.etchCommitTx ?? sentCommitTxid;

  const onConnectBtc = async (kind: BitcoinWalletKind) => {
    setBtcError(null);
    setBtcBusy(true);
    try {
      setBtcWallet(await connectBitcoinWallet(kind));
    } catch (error) {
      setBtcError(error instanceof Error ? error.message : "Could not connect Bitcoin wallet.");
    } finally {
      setBtcBusy(false);
    }
  };

  const onPayEtchFee = async () => {
    if (!btcWallet || !record?.etchCommitAddress || !record.etchRequiredSats || !record.poolId) return;
    setBtcError(null);
    setBtcBusy(true);
    try {
      const txid = await sendBitcoinEtchFee(btcWallet.kind, record.etchCommitAddress, Number(record.etchRequiredSats));
      setSentCommitTxid(txid);
      await reportEtchCommit(record.poolId, txid).catch(() => undefined);
    } catch (error) {
      setBtcError(error instanceof Error ? error.message : "Bitcoin payment failed.");
    } finally {
      setBtcBusy(false);
    }
  };

  const onCopyAddress = async () => {
    if (!record?.etchCommitAddress) return;
    await navigator.clipboard.writeText(record.etchCommitAddress);
    setCopiedAddress(true);
    setTimeout(() => setCopiedAddress(false), 2000);
  };

  const wallets = availableBitcoinWallets();

  return (
    <Panel title={operatorCopy.trackerTitle}>
      <div className={controls.stack}>
        <div className={styles.progressBox} role="status" aria-live="polite">
          <div className={styles.progressHeader}>
            {percent < 100 && !failed && <span className={styles.spinner} aria-hidden="true" />}
            <span>
              {failed ? "Launch paused — check step details below" : `${percent}% complete`}
            </span>
          </div>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${percent}%` }} />
          </div>
        </div>
        {needsFunding && record?.etchCommitAddress && record.etchRequiredSats && (
          <div className={styles.btcFundingBox}>
            <p className={styles.btcFundingTitle}>Fund Bitcoin Rune Etch ({record.etchRequiredSats} sats)</p>
            <p className={styles.btcFundingCopy}>
              Connect your Bitcoin wallet ({networkConfig.selfServiceApproval ? "Signet" : "Mainnet"}) to pay the Rune commit fee directly, or send exactly{" "}
              <strong>{record.etchRequiredSats} sats</strong> to:
            </p>
            <code className={styles.btcCode}>{record.etchCommitAddress}</code>
            <div className={styles.btcActions}>
              {!btcWallet ? (
                wallets.map((wallet) => (
                  <button
                    key={wallet.kind}
                    type="button"
                    className={controls.secondary}
                    disabled={btcBusy || !wallet.installed}
                    onClick={() => void onConnectBtc(wallet.kind)}
                    title={wallet.installed ? `Connect ${wallet.label}` : `${wallet.label} extension not detected`}
                  >
                    {wallet.installed ? `Connect ${wallet.label}` : `${wallet.label} (not installed)`}
                  </button>
                ))
              ) : (
                <button type="button" className={controls.primary} disabled={btcBusy} onClick={() => void onPayEtchFee()}>
                  {btcBusy ? "Sending..." : `Pay ${record.etchRequiredSats} sats (${shortAddress(btcWallet.address)})`}
                </button>
              )}
              <button type="button" className={controls.secondary} onClick={() => void onCopyAddress()}>
                {copiedAddress ? "Copied" : "Copy address"}
              </button>
            </div>
            {btcError && <p className={styles.btcError}>{btcError}</p>}
          </div>
        )}
        <ProgressSteps
          label={operatorCopy.trackerLabel}
          steps={STEPS.map((id) => ({
            id,
            label: operatorCopy.steps[id],
            state: states[id],
            progress:
              id === "commit" && states.commit === "active"
                ? stepPercent(commitTxidShown)
                : id === "reveal" && states.reveal === "active"
                  ? stepPercent(record?.etchRevealTx)
                  : undefined,
            detail:
              id === "commit" && failed
                ? operatorCopy.launchFailed
                : id === "commit" && states.commit === "active"
                  ? etchDetail(commitTxidShown)
                  : id === "reveal" && states.reveal === "active"
                    ? etchDetail(record?.etchRevealTx)
                    : undefined,
            link: id === "commit" ? link(commitTxidShown) : id === "reveal" ? link(record?.etchRevealTx) : undefined,
          }))}
        />
      </div>
    </Panel>
  );
}
