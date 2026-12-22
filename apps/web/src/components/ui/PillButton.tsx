import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import styles from "./PillButton.module.css";

type PillButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "pill" | "round";
};

export function PillButton({ variant = "pill", className, type = "button", ...props }: PillButtonProps) {
  return <button type={type} className={cn(styles.button, styles[variant], className)} {...props} />;
}
