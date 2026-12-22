import { SiteFooter } from "@/components/footer/SiteFooter";
import { SiteHeader } from "@/components/header/SiteHeader";
import { TerminalProvider } from "@/components/terminal/TerminalProvider";

/** Marketing pages: home with the terminal, and the docs. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <TerminalProvider>
      <SiteHeader />
      <main>{children}</main>
      <SiteFooter />
    </TerminalProvider>
  );
}
