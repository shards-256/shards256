import type { Metadata } from "next";
import { AppShell } from "@/components/app/AppShell";
import { TxModalProvider } from "@/components/app/TxModalProvider";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: { default: "App", template: `%s | ${siteConfig.name} App` },
  description: siteConfig.description,
};

export default function AppsLayout({ children }: LayoutProps<"/apps">) {
  return (
    <TxModalProvider>
      <AppShell>{children}</AppShell>
    </TxModalProvider>
  );
}
