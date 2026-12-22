/**
 * A character grid for ASCII drawings. Each cell keeps a brightness (0..1) and a depth, so
 * scenes can plot 3D points and lines and the nearest, brightest one wins.
 */

/** Dark to bright. Plain ASCII so every font renders it the same way. */
export const RAMP = " .,:;-=+*#%@";

/** Width of a monospace cell divided by its height (advance 0.6em, line-height 1). */
export const CELL_ASPECT = 0.6;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export class AsciiGrid {
  readonly cols: number;
  readonly rows: number;
  private readonly light: Float32Array;
  private readonly depth: Float32Array;
  private readonly glyph: (string | null)[];

  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.light = new Float32Array(cols * rows);
    this.depth = new Float32Array(cols * rows).fill(-Infinity);
    this.glyph = new Array(cols * rows).fill(null);
  }

  /** Scene units per cell: the drawing spans [-1, 1] vertically. */
  get unit(): number {
    return 2 / this.rows;
  }

  /** Scene-space position of a cell's center, y pointing up. */
  cellToScene(col: number, row: number): { x: number; y: number } {
    return {
      x: (col + 0.5 - this.cols / 2) * this.unit * CELL_ASPECT,
      y: (this.rows / 2 - row - 0.5) * this.unit,
    };
  }

  /** Cell under a scene-space point. */
  sceneToCell(x: number, y: number): { col: number; row: number } {
    return {
      col: Math.floor(x / (this.unit * CELL_ASPECT) + this.cols / 2),
      row: Math.floor(this.rows / 2 - y / this.unit),
    };
  }

  /** Brightness for a cell, keeping whatever is in front. */
  set(col: number, row: number, value: number, z = 0, glyph?: string): void {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return;
    const index = row * this.cols + col;
    if (z < this.depth[index]) return;
    this.depth[index] = z;
    this.light[index] = value;
    this.glyph[index] = glyph ?? null;
  }

  /** A 3D point projected orthographically. */
  point(p: Vec3, value: number, glyph?: string): void {
    const { col, row } = this.sceneToCell(p.x, p.y);
    this.set(col, row, value, p.z, glyph);
  }

  /** A 3D segment, sampled about once per cell. */
  line(a: Vec3, b: Vec3, value: (z: number) => number, glyph?: string): void {
    const dx = (b.x - a.x) / (this.unit * CELL_ASPECT);
    const dy = (b.y - a.y) / this.unit;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 1.5));
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
      this.point(p, value(p.z), glyph);
    }
  }

  /** Fills every cell from a shader that returns brightness 0..1. */
  shade(shader: (x: number, y: number) => number): void {
    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        const { x, y } = this.cellToScene(col, row);
        const value = shader(x, y);
        if (value > 0) this.set(col, row, value, -1e9);
      }
    }
  }

  toString(): string {
    const lines: string[] = [];
    for (let row = 0; row < this.rows; row += 1) {
      let line = "";
      for (let col = 0; col < this.cols; col += 1) {
        const index = row * this.cols + col;
        const glyph = this.glyph[index];
        if (glyph) {
          line += glyph;
          continue;
        }
        const value = Math.min(1, Math.max(0, this.light[index]));
        line += RAMP[Math.round(value * (RAMP.length - 1))];
      }
      lines.push(line);
    }
    return lines.join("\n");
  }
}

/** Rotation around the y axis, then the x axis. */
export const rotate = (p: Vec3, yaw: number, pitch: number): Vec3 => {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const x1 = p.x * cosY + p.z * sinY;
  const z1 = -p.x * sinY + p.z * cosY;
  const cosX = Math.cos(pitch);
  const sinX = Math.sin(pitch);
  return { x: x1, y: p.y * cosX - z1 * sinX, z: p.y * sinX + z1 * cosX };
};

/** Maps depth in [-1, 1] to a brightness range, nearer is brighter. */
export const depthLight = (z: number, min = 0.25, max = 1): number => min + ((z + 1) / 2) * (max - min);

/** Small deterministic hash in [0, 1). */
export const hash = (a: number, b = 0): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
