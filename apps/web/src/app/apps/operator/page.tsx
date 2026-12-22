import type { Metadata } from "next";
import { AppPageHeading } from "@/components/app/PageHeading";
import { Operator } from "@/components/app/operator/Operator";
import { getAppPage } from "@/content/apps";
import styles from "../page.module.css";

const page = getAppPage("operator");

export const metadata: Metadata = { title: page.title, description: page.summary };

export default function OperatorPage() {
  return (
    <div className={styles.page}>
      <AppPageHeading id="operator" />
      <Operator />
    </div>
  );
}
