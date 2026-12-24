import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const QUERY_TIMEOUT_MS = 30_000;
const FIELDS = ["name", "memory.total", "driver_version"] as const;
const MIB_PER_GIB = 1_024;

export interface Gpu {
  name: string;
  memoryMib: number;
  driverVersion: string;
}

function parseGpu(line: string): Gpu {
  const [name, memory, driverVersion, ...rest] = line.split(",").map((value) => value.trim());
  const memoryMib = Number(memory);
  if (!name || !driverVersion || rest.length > 0 || !Number.isInteger(memoryMib) || memoryMib <= 0) {
    throw new Error(`nvidia-smi described a GPU in an unknown way: ${line}`);
  }
  return { name, memoryMib, driverVersion };
}

/** The GPUs that the NVIDIA driver of this machine reports. */
export async function readGpus(): Promise<Gpu[]> {
  let output: string;
  try {
    ({ stdout: output } = await run("nvidia-smi", [`--query-gpu=${FIELDS.join(",")}`, "--format=csv,noheader,nounits"], { timeout: QUERY_TIMEOUT_MS }));
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    throw new Error(missing ? "nvidia-smi was not found, so the NVIDIA driver is missing" : "nvidia-smi could not read the GPUs. Run it to see why.");
  }
  const gpus = output.trim().split("\n").filter(Boolean).map(parseGpu);
  if (gpus.length === 0) throw new Error("The NVIDIA driver reports no GPU");
  return gpus;
}

/** Many names already hold the memory size, like "NVIDIA H100 80GB HBM3". */
const modelOf = ({ name, memoryMib }: Gpu): string => (/\d\s?GB\b/i.test(name) ? name : `${name} ${Math.round(memoryMib / MIB_PER_GIB)}GB`);

/** Short text for the Operator page, such as "8x NVIDIA H100 80GB HBM3". */
export function describeGpus(gpus: readonly Gpu[]): string {
  const counts = new Map<string, number>();
  for (const gpu of gpus) counts.set(modelOf(gpu), (counts.get(modelOf(gpu)) ?? 0) + 1);
  return [...counts].map(([model, count]) => `${count}x ${model}`).join(" + ");
}
