"use client";

import { useEffect } from "react";
import { ROUTES } from "@/config/routes";
import { errorPageCopy } from "@/content/apps";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { FullPageState } from "@/components/states/FullPageState";
import buttonStyles from "@/components/ui/ButtonLink.module.css";
import { cn } from "@/lib/cn";

/** Catches unexpected failures below the root layout. Details stay in the console, never on screen. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <FullPageState
      illustration="error"
      live
      title={errorPageCopy.title}
      body={errorPageCopy.body}
      actions={
        <>
          <button type="button" className={cn(buttonStyles.button, buttonStyles.primary)} onClick={() => retry()}>
            {errorPageCopy.retry}
          </button>
          <ButtonLink href={ROUTES.home} variant="secondary">
            {errorPageCopy.home}
          </ButtonLink>
        </>
      }
    />
  );
}
