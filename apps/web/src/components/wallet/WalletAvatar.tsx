import type { AvatarComponent } from "@rainbow-me/rainbowkit";

const GRID = 5;
const CELL = 100 / GRID;

/** Deterministic, symmetric pixel identicon derived from the wallet address. */
const cellsFor = (address: string): boolean[] => {
  const hex = address.toLowerCase().replace(/^0x/, "");
  return Array.from({ length: GRID * Math.ceil(GRID / 2) }, (_, index) => parseInt(hex[index % hex.length], 16) % 2 === 0);
};

export function AddressIdenticon({ address, size }: { address: string; size: number }) {
  const cells = cellsFor(address);
  const half = Math.ceil(GRID / 2);

  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" style={{ borderRadius: "50%" }}>
      <rect width="100" height="100" fill="var(--color-surface-raised)" />
      {cells.map((filled, index) => {
        if (!filled) return null;
        const row = Math.floor(index / half);
        const column = index % half;
        const mirrored = GRID - 1 - column;
        return (
          <g key={index} fill="var(--color-accent)">
            <rect x={column * CELL} y={row * CELL} width={CELL} height={CELL} />
            {mirrored !== column && <rect x={mirrored * CELL} y={row * CELL} width={CELL} height={CELL} />}
          </g>
        );
      })}
    </svg>
  );
}

/** RainbowKit avatar override, so no emoji avatar is ever shown. */
export const WalletAvatar: AvatarComponent = ({ address, ensImage, size }) =>
  ensImage ? (
    // eslint-disable-next-line @next/next/no-img-element -- ENS avatars are arbitrary remote URLs
    <img src={ensImage} width={size} height={size} alt="" style={{ borderRadius: "50%" }} />
  ) : (
    <AddressIdenticon address={address} size={size} />
  );
