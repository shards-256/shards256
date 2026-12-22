import type { Metadata } from "next";
import { AppPageHeading } from "@/components/app/PageHeading";
import { HolderDashboard } from "@/components/app/holder/HolderDashboard";
import { getAppPage } from "@/content/apps";
import styles from "../page.module.css";

const page = getAppPage("holder");

export const metadata: Metadata = { title: page.title, description: page.summary };

export default function HolderPage() {
  return (
    <div className={styles.page}>
      <AppPageHeading id="holder" />
      <HolderDashboard />
    </div>
  );
}
