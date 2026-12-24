"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { siteConfig } from "@/config/site";
import { SECTION_IDS } from "@/config/ui";
import { consoleWelcome } from "@/content/scene";
import { pageForCommand, sectionForCommand } from "@/content/sections";
import type { CommandId } from "@/lib/terminal/command-ids";
import { completeCommand } from "@/lib/terminal/registry";
import { Icon } from "@/components/icons/Icon";
import { TerminalBlockView } from "./TerminalBlockView";
import { useTerminal } from "./TerminalProvider";
import styles from "./TerminalConsole.module.css";

const { user, host, cwd } = siteConfig.prompt;
const PROMPT = `${user}@${host} ${cwd} %`;

function Prompt() {
  return <span className={styles.prompt}>{PROMPT}</span>;
}

/** Bridge from a command's output to its full section below the monitor, or its own page. */
function ReadMoreLink({ command }: { command: CommandId }) {
  const { showSection } = useTerminal();
  const section = sectionForCommand(command);
  if (section) {
    return (
      <button type="button" className={styles.sectionLink} onClick={() => showSection(section.anchor)}>
        read the full {section.navLabel.toLowerCase()} section
        <Icon name="arrowDown" size={12} />
      </button>
    );
  }
  const page = pageForCommand[command];
  return page ? (
    <Link href={page.href} className={styles.sectionLink}>
      open the {page.label}
      <Icon name="arrowRight" size={12} />
    </Link>
  ) : null;
}

/** The interactive console: welcome banner, output history and the command line. */
export function TerminalConsole() {
  const { entries, history, run } = useTerminal();
  const [value, setValue] = useState("");
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const consoleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const element = consoleRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [entries]);

  const submit = (input: string) => {
    run(input);
    setValue("");
    setHistoryIndex(null);
  };

  const browseHistory = (direction: -1 | 1) => {
    if (history.length === 0) return;
    const start = historyIndex ?? history.length;
    const next = Math.min(Math.max(start + direction, 0), history.length);
    setHistoryIndex(next === history.length ? null : next);
    setValue(history[next] ?? "");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const handlers: Partial<Record<string, () => void>> = {
      Enter: () => submit(value),
      ArrowUp: () => browseHistory(-1),
      ArrowDown: () => browseHistory(1),
      Tab: () => setValue(completeCommand(value)),
    };
    const handler = handlers[event.key];
    if (!handler) return;
    event.preventDefault();
    handler();
  };

  return (
    <div ref={consoleRef} className={styles.console} onClick={() => inputRef.current?.focus({ preventScroll: true })}>
      <header className={styles.banner}>
        <p className={styles.logo}>{siteConfig.name}</p>
        <p className={styles.tagline}>{siteConfig.device.tagline}</p>
        <p>{consoleWelcome.hint}</p>
        <div className={styles.quick}>
          {consoleWelcome.quickCommands.map((command) => (
            <button key={command} type="button" className={styles.quickButton} onClick={() => submit(command)}>
              {command}
            </button>
          ))}
        </div>
        <p className={styles.tip}>{consoleWelcome.tip}</p>
      </header>

      <div className={styles.log} aria-live="polite">
        {entries.map((entry) =>
          entry.kind === "input" ? (
            <p key={entry.id} className={styles.echo}>
              <Prompt /> {entry.value}
            </p>
          ) : (
            <div key={entry.id} className={styles.output}>
              {entry.blocks.map((block, index) => (
                <TerminalBlockView key={index} block={block} />
              ))}
              {entry.command && <ReadMoreLink command={entry.command} />}
            </div>
          ),
        )}
      </div>

      <label className={styles.inputRow} htmlFor={SECTION_IDS.terminalInput}>
        <Prompt />
        <input
          ref={inputRef}
          id={SECTION_IDS.terminalInput}
          className={styles.input}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Terminal command"
        />
      </label>
    </div>
  );
}
