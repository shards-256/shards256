import Link from "next/link";
import { networkConfig } from "@/config/network";
import { ROUTES } from "@/config/routes";
import { unavailableActionCopy } from "@/content/apps";
import { EmptyState } from "./EmptyState";
import controls from "./controls.module.css";

/** Shown in place of an action whose contract is not deployed on the current network yet. */
export function ComingSoon() {
  return (
    <EmptyState
      illustration="soon"
      title={unavailableActionCopy.title}
      body={unavailableActionCopy.body(networkConfig.chain.name)}
      action={
        <Link href={ROUTES.apps} className={controls.button}>
          {unavailableActionCopy.action}
        </Link>
      }
    />
  );
}
