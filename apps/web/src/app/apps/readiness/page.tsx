import type { Metadata } from "next";
import { ProseBlocks } from "@/components/content/ProseBlocks";
import { AppPageHeading } from "@/components/app/PageHeading";
import { Panel } from "@/components/app/Panel";
import { getAppPage } from "@/content/apps";
import { COMMAND } from "@/lib/terminal/command-ids";
import { getCommandBlocks } from "@/lib/terminal/registry";
import styles from "../page.module.css";

const page = getAppPage("readiness");

export const metadata: Metadata = { title: page.title, description: page.summary };

export default function ReadinessPage() {
  return (
    <div className={styles.page}>
      <AppPageHeading id="readiness" />
      <Panel>
        <ProseBlocks blocks={getCommandBlocks(COMMAND.readiness)} />
      </Panel>
    </div>
  );
}
