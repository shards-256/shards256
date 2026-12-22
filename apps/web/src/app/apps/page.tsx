import { connection } from "next/server";
import { DataState } from "@/components/app/DataState";
import { AppPageHeading } from "@/components/app/PageHeading";
import { PoolTable } from "@/components/app/pools/PoolTable";
import { indexer } from "@/lib/indexer/client";
import styles from "./page.module.css";

export default async function ExplorePage() {
  await connection();
  const pools = await indexer.pools();

  return (
    <div className={styles.page}>
      <AppPageHeading id="explore" />
      {pools.status === "ok" ? <PoolTable pools={pools.data} /> : <DataState status={pools.status} />}
    </div>
  );
}
