import { explorerAddressUrl } from "@/config/network";
import { Icon } from "@/components/icons/Icon";
import controls from "./controls.module.css";

/** Secondary button that opens an address on the Robinhood Chain explorer in a new tab. */
export function ExplorerLink({ address, label }: { address: string; label: string }) {
  return (
    <a className={`${controls.button} ${controls.secondary}`} href={explorerAddressUrl(address)} target="_blank" rel="noopener noreferrer">
      {label}
      <Icon name="arrowUpRight" size={14} />
    </a>
  );
}
