import type { Metadata } from "next";
import { AppPageHeading } from "@/components/app/PageHeading";
import { SubmitJob } from "@/components/app/submit/SubmitJob";
import { getAppPage } from "@/content/apps";
import styles from "../page.module.css";

const page = getAppPage("submit");

export const metadata: Metadata = { title: page.title, description: page.summary };

export default async function SubmitJobPage({ searchParams }: PageProps<"/apps/submit">) {
  const { pool } = await searchParams;
  return (
    <div className={styles.page}>
      <AppPageHeading id="submit" />
      <SubmitJob initialPoolId={typeof pool === "string" ? pool : undefined} />
    </div>
  );
}
