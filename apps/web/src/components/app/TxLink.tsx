import { bitcoinTxUrl, explorerTxUrl } from "@/config/network";
import { shortAddress } from "@/lib/format";
import styles from "./TxLink.module.css";

/** Link to a transaction on the Robinhood Chain or Bitcoin explorer, or a dash when there is none yet. */
export function TxLink({ hash, chain }: { hash: string | null; chain: "robinhood" | "bitcoin" }) {
  if (!hash) return <span className={styles.none}>Pending</span>;
  const href = chain === "bitcoin" ? bitcoinTxUrl(hash) : explorerTxUrl(hash);
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={styles.link}>
      {shortAddress(hash)}
    </a>
  );
}
