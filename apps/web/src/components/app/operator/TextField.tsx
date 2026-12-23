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
}

export function TextField({ label, value, onChange, error, hint, placeholder, mono }: TextFieldProps) {
  const errorId = useId();
  return (
    <label className={controls.field}>
      <span className={controls.label}>{label}</span>
      <input
        className={cn(controls.input, mono && controls.mono)}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <span id={errorId} className={controls.error}>
          {operatorCopy.errors[error]}
        </span>
      ) : (
        hint && <span className={controls.hint}>{hint}</span>
      )}
    </label>
  );
}
