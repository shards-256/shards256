import Link from "next/link";
import { cn } from "@/lib/cn";
import styles from "./ButtonLink.module.css";

interface ButtonLinkProps {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "secondary";
  size?: "small" | "regular";
  external?: boolean;
}

export function ButtonLink({ href, children, variant = "primary", size = "regular", external = false }: ButtonLinkProps) {
  const className = cn(styles.button, styles[variant], styles[size]);
  return external ? (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}
