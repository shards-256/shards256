"use client";

import { errorPageCopy } from "@/content/apps";
import "./globals.css";
import styles from "./global-error.module.css";

/** Last-resort fallback when the root layout itself fails. Renders its own document, so it stays minimal. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>{errorPageCopy.title}</title>
        <main className={styles.page}>
          <div className={styles.content}>
            <h1 className={styles.title}>{errorPageCopy.title}</h1>
            <p className={styles.body}>{errorPageCopy.body}</p>
            <button type="button" className={styles.button} onClick={() => retry()}>
              {errorPageCopy.retry}
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
