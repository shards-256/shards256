import { AsciiGrid, depthLight, hash, rotate, type Vec3 } from "./grid";

/** Draws one frame of a scene at time `t` (seconds). */
type Scene = (grid: AsciiGrid, t: number) => void;

const TAU = Math.PI * 2;

/** A planet of nodes with an orbit ring: the network as a whole. */
const globe: Scene = (grid, t) => {
  const radius = 0.86;
  const yaw = t * 0.25;
  const light = { x: -0.45, y: 0.5, z: 0.74 };

  grid.shade((x, y) => {
    const d2 = x * x + y * y;
    if (d2 > radius * radius) return 0;
    const z = Math.sqrt(radius * radius - d2);
    const n = { x: x / radius, y: y / radius, z: z / radius };
    const local = rotate(n, -yaw, 0);
    const lon = Math.atan2(local.x, local.z);
    const lat = Math.asin(local.y);
    const land =
      Math.sin(3 * lon) * Math.cos(2 * lat) +
      0.5 * Math.sin(5 * lon + 1.3) * Math.sin(4 * lat + 0.7) +
      0.3 * Math.sin(9 * lon + 2) * Math.cos(7 * lat);
    const lit = Math.max(0, n.x * light.x + n.y * light.y + n.z * light.z);
    if (land > 0.3) return 0.5 + 0.5 * lit;
    return 0.06 + 0.14 * lit;
  });

  // Orbit: a tilted ring of nodes passing in front of and behind the planet.
  for (let i = 0; i < 90; i += 1) {
    const angle = (i / 90) * TAU + t * 0.4;
    const p = rotate({ x: 1.22 * Math.cos(angle), y: 0, z: 1.22 * Math.sin(angle) }, 0.3, 0.32);
    const hidden = p.z < 0 && p.x * p.x + p.y * p.y < radius * radius;
    if (!hidden) grid.point({ ...p, z: p.z + 2 }, i % 15 === 0 ? 1 : 0.35, i % 15 === 0 ? "o" : undefined);
  }
};

/** A rotating cube of lattice points: the maths under ML-KEM and ML-DSA. */
const lattice: Scene = (grid, t) => {
  const size = 4;
  const span = 0.62;
  const yaw = t * 0.35;
  const pitch = 0.5;
  const at = (i: number, j: number, k: number): Vec3 =>
    rotate({ x: (i / size - 0.5) * 2 * span, y: (j / size - 0.5) * 2 * span, z: (k / size - 0.5) * 2 * span }, yaw, pitch);
  const pulse = Math.floor(t * 1.5);

  // Two short basis vectors: the hard problem is finding them from a skewed basis.
  grid.line(at(0, 0, 0), at(1, 2, 0), () => 0.55);
  grid.line(at(0, 0, 0), at(2, 0, 1), () => 0.55);
  for (let i = 0; i <= size; i += 1) {
    for (let j = 0; j <= size; j += 1) {
      for (let k = 0; k <= size; k += 1) {
        const p = at(i, j, k);
        const lit = hash(i * 16 + j * 4 + k, pulse) > 0.9;
        const node = lit ? "@" : p.z > 0.25 ? "O" : p.z > -0.25 ? "o" : "+";
        grid.point({ ...p, z: p.z + 0.01 }, 1, node);
      }
    }
  }
};

/** Packets flowing into a sealed, rotating enclave. */
const enclave: Scene = (grid, t) => {
  const s = 0.55;
  const yaw = t * 0.5;
  const pitch = 0.45;
  const corners: Vec3[] = [];
  for (const x of [-s, s]) for (const y of [-s, s]) for (const z of [-s, s]) corners.push(rotate({ x, y, z }, yaw, pitch));
  const edges = [
    [0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7],
  ] as const;
  for (const [a, b] of edges) grid.line(corners[a], corners[b], (z) => depthLight(z, 0.35, 1));

  // Core: a small spinning ring inside the cube.
  for (let i = 0; i < 40; i += 1) {
    const angle = (i / 40) * TAU;
    const p = rotate({ x: 0.22 * Math.cos(angle), y: 0.22 * Math.sin(angle), z: 0 }, -t * 1.2, 0.9);
    grid.point(p, depthLight(p.z, 0.4, 0.9));
  }

  // Packets: plain on the way in, locked once they reach the cube.
  for (let lane = 0; lane < 3; lane += 1) {
    for (let n = 0; n < 3; n += 1) {
      const phase = (t * 0.35 + n / 3 + lane * 0.17) % 1;
      const x = -1.25 + phase * 1.2;
      const y = (lane - 1) * 0.3;
      grid.point({ x, y, z: 3 }, 0.9, x < -0.55 ? "o" : "#");
      grid.point({ x: x - grid.unit * 0.6, y, z: 3 }, 0.3);
    }
  }
  for (let i = 0; i < 3; i += 1) {
    const y = (i - 1) * 0.6;
    grid.point({ x: 1.05, y, z: 3 }, 1, ">");
  }
};

/** Three stacked layers: Bitcoin, Robinhood Chain and the compute nodes. */
const layers: Scene = (grid, t) => {
  const yaw = t * 0.3 + 0.6;
  const pitch = 0.22;
  const half = 0.56;
  const levels = [0.6, 0, -0.6];
  const step = 0.112;

  levels.forEach((level, index) => {
    for (let a = -half; a <= half + 1e-6; a += step) {
      for (let b = -half; b <= half + 1e-6; b += step) {
        const edge = Math.abs(Math.abs(a) - half) < 1e-6 || Math.abs(Math.abs(b) - half) < 1e-6;
        const p = rotate({ x: a, y: level, z: b }, yaw, pitch);
        const value = edge ? depthLight(p.z, 0.5, 1) : depthLight(p.z, 0.08, 0.3) * (index === 2 ? 1.4 : 1);
        grid.point(p, value);
      }
    }
  });

  // Anchors between the layers, with a signal travelling up them.
  const climb = (t * 0.6) % 1;
  for (const [cx, cz] of [[-half, -half], [half, -half], [-half, half], [half, half]] as const) {
    const bottom = rotate({ x: cx, y: levels[2], z: cz }, yaw, pitch);
    const top = rotate({ x: cx, y: levels[0], z: cz }, yaw, pitch);
    grid.point(bottom, 1, "+");
    grid.point(top, 1, "+");
    const y = levels[2] + (levels[0] - levels[2]) * climb;
    grid.point({ ...rotate({ x: cx, y, z: cz }, yaw, pitch), z: 5 }, 1, "*");
  }
};

/** A GPU die whose cores light up as jobs land on them. */
const chip: Scene = (grid, t) => {
  const half = 0.78;
  const { col: left, row: top } = grid.sceneToCell(-half, half);
  const { col: right, row: bottom } = grid.sceneToCell(half, -half);

  for (let col = left; col <= right; col += 1) {
    grid.set(col, top, 1, 1, "-");
    grid.set(col, bottom, 1, 1, "-");
    if ((col - left) % 3 === 1) {
      grid.set(col, top - 1, 0.6, 1, "|");
      grid.set(col, top - 2, 0.6, 1, "|");
      grid.set(col, bottom + 1, 0.6, 1, "|");
      grid.set(col, bottom + 2, 0.6, 1, "|");
    }
  }
  for (let row = top; row <= bottom; row += 1) {
    grid.set(left, row, 1, 1, row === top || row === bottom ? "+" : "|");
    grid.set(right, row, 1, 1, row === top || row === bottom ? "+" : "|");
    if ((row - top) % 2 === 1) {
      grid.set(left - 1, row, 0.6, 1, "-");
      grid.set(left - 2, row, 0.6, 1, "-");
      grid.set(left - 3, row, 0.6, 1, "-");
      grid.set(right + 1, row, 0.6, 1, "-");
      grid.set(right + 2, row, 0.6, 1, "-");
      grid.set(right + 3, row, 0.6, 1, "-");
    }
  }

  // Cores: a grid of blocks with a gap of one cell, each busy or idle.
  const cores = 6;
  const innerLeft = left + 2;
  const innerTop = top + 2;
  const width = right - left - 3;
  const height = bottom - top - 3;
  const tick = Math.floor(t * 2.5);
  for (let i = 0; i < cores; i += 1) {
    for (let j = 0; j < cores; j += 1) {
      const c0 = innerLeft + Math.floor((i * width) / cores);
      const c1 = innerLeft + Math.floor(((i + 1) * width) / cores) - 2;
      const r0 = innerTop + Math.floor((j * height) / cores);
      const r1 = innerTop + Math.floor(((j + 1) * height) / cores) - 1;
      const load = hash(i * 7 + j, Math.floor((tick + i + j * 2) / 3));
      for (let col = c0; col <= c1; col += 1) {
        for (let row = r0; row <= r1; row += 1) {
          grid.set(col, row, load > 0.55 ? 0.55 + load * 0.45 : 0.12, 0);
        }
      }
    }
  }
};

/** Signatures spreading out from a node: every receipt is checked. */
const ripple: Scene = (grid, t) => {
  grid.shade((x, y) => {
    const r = Math.hypot(x, y);
    const wave = 0.5 + 0.5 * Math.sin(16 * r - t * 3);
    return wave * Math.max(0, 1 - r / 1.25) * 0.95;
  });
  const sweep = t * 0.8;
  for (let i = 0; i < 24; i += 1) {
    const r = (i / 24) * 1.1;
    grid.point({ x: r * Math.cos(sweep), y: r * Math.sin(sweep), z: 4 }, 1);
  }
  grid.point({ x: 0, y: 0, z: 5 }, 1, "@");
};

/** Two strands joined by rungs: the two SDK calls, encrypt and verify. */
const helix: Scene = (grid, t) => {
  const radius = 0.5;
  for (let x = -1.25; x <= 1.25; x += grid.unit * 0.3) {
    const angle = x * 3.4 + t * 1.4;
    const a = { x, y: radius * Math.sin(angle), z: radius * Math.cos(angle) };
    const b = { x, y: -a.y, z: -a.z };
    grid.point(a, depthLight(a.z / radius, 0.3, 1));
    grid.point(b, depthLight(b.z / radius, 0.3, 1));
  }
  const spacing = 0.18;
  const offset = ((t * 0.25) % spacing) - spacing;
  for (let x = -1.25 + offset; x <= 1.25; x += spacing) {
    const angle = x * 3.4 + t * 1.4;
    const a = { x, y: radius * Math.sin(angle), z: radius * Math.cos(angle) };
    grid.line(a, { x, y: -a.y, z: -a.z }, (z) => depthLight(z / radius, 0.08, 0.3));
  }
};

/** Two sources interfering: classical and post-quantum, side by side. */
const interference: Scene = (grid, t) => {
  grid.shade((x, y) => {
    const d1 = Math.hypot(x + 0.55, y);
    const d2 = Math.hypot(x - 0.55, y);
    const v = (Math.sin(18 * d1 - t * 3) + Math.sin(18 * d2 - t * 3)) / 2;
    const fade = Math.max(0, 1 - Math.hypot(x / 1.4, y / 1.05));
    return Math.abs(v) * fade;
  });
  grid.point({ x: -0.55, y: 0, z: 5 }, 1, "@");
  grid.point({ x: 0.55, y: 0, z: 5 }, 1, "@");
};

/** Readiness meters, one per layer, filling to where each one stands today. */
const meters: Scene = (grid, t) => {
  const levels = [1, 1, 0.92, 0.75, 0.6, 0.35];
  const barWidth = 5;
  const gap = 3;
  const total = levels.length * barWidth + (levels.length - 1) * gap;
  const left = Math.floor((grid.cols - total) / 2);
  const top = 3;
  const bottom = grid.rows - 4;
  const height = bottom - top;
  const rise = Math.min(1, (t % 9) / 2.5);

  for (let col = left - 2; col < left + total + 2; col += 1) grid.set(col, bottom + 1, 0.6, 0, "-");
  levels.forEach((level, index) => {
    const c0 = left + index * (barWidth + gap);
    const filled = Math.round(height * level * (0.15 + 0.85 * rise));
    for (let row = 0; row < height; row += 1) {
      const y = bottom - row;
      for (let col = c0; col < c0 + barWidth; col += 1) {
        if (row < filled) grid.set(col, y, row === filled - 1 ? 1 : 0.62, 0);
        else if ((row + col) % 2 === 0) grid.set(col, y, 0.1, 0);
      }
    }
    const blink = Math.floor(t * 2) % 2 === 0;
    if (level < 1 && blink) grid.set(c0 + Math.floor(barWidth / 2), bottom - Math.round(height * level) - 1, 1, 1, "_");
  });
};

/** A chain of blocks sliding past, each one hashed into the next. */
const blocks: Scene = (grid, t) => {
  const width = 14;
  const height = 9;
  const gap = 5;
  const pitch = width + gap;
  const shift = Math.floor((t * 6) % pitch);
  const top = Math.floor((grid.rows - height) / 2);
  const bottom = top + height - 1;
  const tick = Math.floor(t * 6 / pitch);

  for (let n = -1; n * pitch - shift < grid.cols; n += 1) {
    const left = n * pitch - shift + 2;
    const right = left + width - 1;
    for (let col = left; col <= right; col += 1) {
      grid.set(col, top, 1, 1, col === left || col === right ? "+" : "-");
      grid.set(col, bottom, 1, 1, col === left || col === right ? "+" : "-");
    }
    for (let row = top + 1; row < bottom; row += 1) {
      grid.set(left, row, 1, 1, "|");
      grid.set(right, row, 1, 1, "|");
    }
    // Header line and a few transaction rows inside each block.
    for (let col = left + 2; col <= right - 2; col += 1) grid.set(col, top + 2, 0.7, 1, "=");
    for (let row = top + 4; row < bottom - 1; row += 1) {
      for (let col = left + 2; col <= right - 2; col += 1) {
        grid.set(col, row, hash(col - left + row * 31, n + tick) > 0.45 ? 0.55 : 0.12, 1);
      }
    }
    // Link to the next block: the previous hash travels along it.
    const mid = top + Math.floor(height / 2);
    for (let col = right + 1; col < right + gap + 1; col += 1) grid.set(col, mid, 0.5, 1, "-");
    grid.set(right + 1 + (Math.floor(t * 8) % gap), mid, 1, 2, "o");
  }

  // Bitcoin anchors underneath: one in every few blocks carries the epoch root.
  for (let col = 0; col < grid.cols; col += 1) {
    grid.set(col, bottom + 4, (col + shift) % 4 === 0 ? 0.6 : 0.15, 0);
  }
};

export const ASCII_SCENES = { globe, lattice, enclave, layers, chip, ripple, helix, interference, meters, blocks } as const;

export type AsciiSceneName = keyof typeof ASCII_SCENES;

/** Renders one frame as text. */
export const renderAsciiScene = (name: AsciiSceneName, t: number, cols: number, rows: number): string => {
  const grid = new AsciiGrid(cols, rows);
  ASCII_SCENES[name](grid, t);
  return grid.toString();
};
