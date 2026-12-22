import type { Metadata } from "next";
import { AppPageHeading } from "@/components/app/PageHeading";
import { ReceiptLookup } from "@/components/app/receipts/ReceiptLookup";
import { getAppPage } from "@/content/apps";
import styles from "../page.module.css";

const page = getAppPage("receipts");

export const metadata: Metadata = { title: page.title, description: page.summary };

export default function ReceiptsPage() {
  return (
    <div className={styles.page}>
      <AppPageHeading id="receipts" />
      <ReceiptLookup />
    </div>
  );
}
