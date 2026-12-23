import Image from "next/image";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/cn";
import styles from "./BrandMark.module.css";

interface BrandMarkProps {
  className?: string;
}

/** SHARDS256 logo mark paired with the site name. */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <span className={cn(styles.brand, className)}>
      <Image src="/logo.png" alt="" width={24} height={24} className={styles.mark} priority />
      <span>{siteConfig.name}</span>
    </span>
  );
}
