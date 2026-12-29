import { useId } from "react";
import { operatorCopy } from "@/content/apps";
import { cn } from "@/lib/cn";
import controls from "../controls.module.css";
import type { FieldError } from "./validation";

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: FieldError;
  hint?: string;
  placeholder?: string;
  mono?: boolean;
  options?: readonly string[];
  maxBytes?: number;
}

const utf8Bytes = (text: string): number => new TextEncoder().encode(text.trim()).length;

export function TextField({ label, value, onChange, error, hint, placeholder, mono, options, maxBytes }: TextFieldProps) {
  const errorId = useId();
  const listId = useId();
  const byteCount = maxBytes !== undefined ? utf8Bytes(value) : undefined;
  const limitHint = maxBytes !== undefined ? `${byteCount} / ${maxBytes} bytes` : undefined;
  const displayHint = [hint, limitHint].filter(Boolean).join(" · ");

  return (
    <label className={controls.field}>
      <span className={controls.label}>{label}</span>
      <input
        className={cn(controls.input, mono && controls.mono)}
        value={value}
        placeholder={placeholder}
        list={options ? listId : undefined}
        maxLength={maxBytes}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {options && (
        <datalist id={listId}>
          {options.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      )}
      {error ? (
        <span id={errorId} className={controls.error}>
          {operatorCopy.errors[error]}
        </span>
      ) : (
        displayHint && <span className={controls.hint}>{displayHint}</span>
      )}
    </label>
  );
}
