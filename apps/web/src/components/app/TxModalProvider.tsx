"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { explorerTxUrl } from "@/config/network";
import { actionCopy } from "@/content/apps";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/icons/Icon";
import controls from "./controls.module.css";

interface TxModalData {
  hash: string;
  message?: string;
}

interface TxModalContextValue {
  showSuccess: (data: TxModalData) => void;
}

const TxModalContext = createContext<TxModalContextValue | null>(null);

export function TxModalProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<TxModalData | null>(null);
  const lastShownHash = useRef<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const showSuccess = useCallback((data: TxModalData) => {
    if (lastShownHash.current === data.hash) return;
    lastShownHash.current = data.hash;
    setModal(data);
  }, []);

  const close = useCallback(() => {
    dialogRef.current?.close();
    setModal(null);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modal && !dialog.open) dialog.showModal();
  }, [modal]);

  return (
    <TxModalContext.Provider value={{ showSuccess }}>
      {children}
      <dialog ref={dialogRef} className={controls.modal} onCancel={close} aria-labelledby="tx-modal-title">
        {modal && (
          <div className={controls.stack}>
            <div className={controls.modalHeader}>
              <span className={cn(controls.badge, controls.badgeOk)}>Confirmed</span>
              <h2 id="tx-modal-title" className={controls.modalTitle}>
                Transaction successful
              </h2>
              <p className={controls.note}>{modal.message ?? "Your transaction is confirmed on the network."}</p>
            </div>
            <div className={controls.field}>
              <span className={controls.label}>Transaction hash</span>
              <code className={cn(controls.modalHash, controls.mono)}>{modal.hash}</code>
            </div>
            <div className={controls.modalActions}>
              <a href={explorerTxUrl(modal.hash)} target="_blank" rel="noopener noreferrer" className={controls.button}>
                {actionCopy.viewTx}
                <Icon name="arrowUpRight" size={16} />
              </a>
              <button type="button" className={cn(controls.button, controls.secondary)} onClick={close}>
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>
    </TxModalContext.Provider>
  );
}

export const useTxModal = (): TxModalContextValue | null => useContext(TxModalContext);
