import { siteConfig } from "@/config/site";
import { cn } from "@/lib/cn";
import styles from "./GraphicsCard.module.css";

/** Card size in drawing units. GraphicsCard.module.css uses the same numbers for the 3D box. */
const WIDTH = 560;
const HEIGHT = 250;
const DEPTH = 92;

const FAN = { y: 125, radius: 104, rotorRadius: 98, hubRadius: 29, blades: 11 } as const;
const FAN_CENTERS = [130, 430] as const;

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** A point on a circle around the origin, rounded so the markup stays short. */
const polar = (radius: number, degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  return `${(radius * Math.cos(angle)).toFixed(1)} ${(radius * Math.sin(angle)).toFixed(1)}`;
};

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

const BLADE = [
  `M${polar(FAN.hubRadius - 2, 0)}`,
  `Q${polar(64, -6)} ${polar(FAN.rotorRadius - 5, 24)}`,
  `A${FAN.rotorRadius - 5} ${FAN.rotorRadius - 5} 0 0 1 ${polar(FAN.rotorRadius - 5, 49)}`,
  `Q${polar(62, 24)} ${polar(FAN.hubRadius - 2, 30)}Z`,
].join("");

const SHROUD = [`M0 0H${WIDTH}V${HEIGHT}H0Z`, ...FAN_CENTERS.map((x) => circle(x, FAN.y, FAN.radius))].join("");

/** Heatsink fins, seen through the fan openings. */
function Heatsink() {
  return (
    <svg className={cn(styles.face, styles.heatsink)} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <rect className={styles.void} x="4" y="4" width={WIDTH - 8} height={HEIGHT - 8} />
      {range(68).map((index) => (
        <rect key={index} className={styles.fin} x={10 + index * 8} y="8" width="3" height={HEIGHT - 16} />
      ))}
      {[62, 125, 188].map((y) => (
        <rect key={y} className={styles.heatPipe} x="8" y={y - 6} width={WIDTH - 16} height="12" />
      ))}
    </svg>
  );
}

function Rotor() {
  return (
    <svg className={styles.rotor} viewBox="-100 -100 200 200">
      <defs>
        <linearGradient id="gpu-blade" gradientUnits="userSpaceOnUse" x1="60" y1="0" x2="48" y2="48">
          <stop className={styles.bladeLight} offset="0" />
          <stop className={styles.bladeMid} offset="0.3" />
          <stop className={styles.bladeDark} offset="1" />
        </linearGradient>
      </defs>
      {range(FAN.blades).map((index) => (
        <path key={index} d={BLADE} fill="url(#gpu-blade)" transform={`rotate(${((index * 360) / FAN.blades).toFixed(2)})`} />
      ))}
      <circle className={styles.rotorRing} r={FAN.rotorRadius - 4} />
    </svg>
  );
}

/** The fan side: a shroud with two real openings, so the fans sit behind it. */
function Shroud() {
  return (
    <svg className={cn(styles.face, styles.shroud)} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <defs>
        <linearGradient id="gpu-shroud" x1="0" y1="0" x2="0.55" y2="1">
          <stop className={styles.caseLight} offset="0" />
          <stop className={styles.caseMid} offset="0.45" />
          <stop className={styles.caseDark} offset="1" />
        </linearGradient>
        <linearGradient id="gpu-lip" x1="0" y1="0" x2="0" y2="1">
          <stop className={styles.lipDark} offset="0" />
          <stop className={styles.lipLight} offset="1" />
        </linearGradient>
        <radialGradient id="gpu-hub" cx="0.36" cy="0.28" r="0.8">
          <stop className={styles.caseLight} offset="0" />
          <stop className={styles.caseDark} offset="1" />
        </radialGradient>
      </defs>

      <path d={SHROUD} fill="url(#gpu-shroud)" fillRule="evenodd" />
      <path className={styles.edge} d="M1 249V1H559" />

      {/* Centre plate between the fans. */}
      <path className={styles.plate} d="M236 0H324L302 46Q280 82 280 125Q280 168 258 204L236 250H324L302 204Q280 168 280 125Q280 82 258 46Z" />
      <path className={styles.seam} d="M228 0L250 44Q272 82 272 125T250 206L228 250M332 0L310 44Q288 82 288 125T310 206L332 250" />

      {FAN_CENTERS.map((x) => (
        <g key={x}>
          <circle className={styles.lip} cx={x} cy={FAN.y} r={FAN.radius + 1.5} stroke="url(#gpu-lip)" />
          <circle className={styles.lipShade} cx={x} cy={FAN.y} r={FAN.radius - 1.5} />
          <circle cx={x} cy={FAN.y} r={FAN.hubRadius} fill="url(#gpu-hub)" />
          <circle className={styles.hubRing} cx={x} cy={FAN.y} r={FAN.hubRadius - 6} />
          <text className={styles.hubLabel} x={x} y={FAN.y}>
            256
          </text>
        </g>
      ))}

      {[14, WIDTH - 14].flatMap((x) =>
        [14, HEIGHT - 14].map((y) => (
          <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
            <circle className={styles.screw} r="4.5" />
            <path className={styles.screwSlot} d="M-2.5 -2.500L2.5 2.500M2.5 -2.500L-2.5 2.5" />
          </g>
        )),
      )}
    </svg>
  );
}

/** The top edge: shroud, fins and backplate, with the lit name and the power socket. */
function TopEdge() {
  return (
    <svg className={cn(styles.face, styles.top)} viewBox={`0 0 ${WIDTH} ${DEPTH}`}>
      <rect className={styles.void} width={WIDTH} height={DEPTH} />
      {range(92).map((index) => (
        <rect key={index} className={styles.fin} x={4 + index * 6} y="10" width="2.5" height="34" />
      ))}
      <rect className={styles.board} y="8" width={WIDTH} height="4" />
      <rect className={styles.backplate} width={WIDTH} height="7" />
      <path className={styles.topShroud} d={`M0 40H150L162 28H398L410 40H${WIDTH}V${DEPTH}H0Z`} />
      <text className={styles.name} x="280" y="63">
        {siteConfig.name}
      </text>
      <g transform="translate(452 14)">
        <rect className={styles.socket} width="74" height="24" rx="2" />
        {range(6).flatMap((column) =>
          range(2).map((row) => (
            <rect key={`${column}-${row}`} className={styles.pin} x={6 + column * 11} y={4 + row * 9.5} width="7" height="6.5" rx="1" />
          )),
        )}
      </g>
    </svg>
  );
}

/** The metal bracket with the display outputs. */
function Bracket() {
  return (
    <svg className={cn(styles.face, styles.bracket)} viewBox={`0 0 ${DEPTH} ${HEIGHT}`}>
      <defs>
        <linearGradient id="gpu-metal" x1="0" y1="0" x2="1" y2="1">
          <stop className={styles.metalLight} offset="0" />
          <stop className={styles.metalDark} offset="1" />
        </linearGradient>
      </defs>
      <rect width={DEPTH} height={HEIGHT} fill="url(#gpu-metal)" />
      {[24, 72, 120, 168].map((y) => (
        <g key={y} transform={`translate(14 ${y})`}>
          <path className={styles.port} d="M0 0H20V38H7L0 31Z" />
          <rect className={styles.portTongue} x="8" y="7" width="4" height="22" />
        </g>
      ))}
      {range(11).map((index) => (
        <rect key={index} className={styles.vent} x="50" y={24 + index * 18} width="30" height="9" rx="4.5" />
      ))}
    </svg>
  );
}

/** The board edge with its gold contacts, below the shroud. */
function EdgeConnector() {
  return (
    <svg className={styles.connector} viewBox="0 0 240 44">
      <path className={styles.board} d="M0 0H240V38L234 44H62V22H54V44H6L0 38Z" />
      {range(36).map((index) => {
        const x = 7 + index * 6.3;
        return x > 48 && x < 64 ? null : <rect key={index} className={styles.contact} x={x.toFixed(1)} y="16" width="4" height="26" />;
      })}
    </svg>
  );
}

/** A two-fan graphics card, drawn in SVG and assembled as a box in CSS 3D. Decoration only. */
export function GraphicsCard({ className }: { className?: string }) {
  return (
    <div className={cn(styles.stage, className)} aria-hidden="true">
      <div className={styles.shadow} />
      <div className={styles.card}>
        <EdgeConnector />
        <Heatsink />
        {FAN_CENTERS.map((x, index) => (
          <div key={x} className={cn(styles.fan, index === 0 ? styles.fanLeft : styles.fanRight)}>
            <Rotor />
          </div>
        ))}
        <TopEdge />
        <Bracket />
        <Shroud />
      </div>
    </div>
  );
}
