import { spawn } from "node:child_process";
import { JobError } from "./job-error.ts";

/** Paths inside the container. This is all an image has to know: read one file, write the other, exit with 0. */
const INPUT_PATH = "/job/input";
const OUTPUT_DIRECTORY = "/job/output";
export const OUTPUT_FILE = "result";
const MAX_PROCESSES = 1_024;

/** Runs the Docker command line without a shell. The output of a job may hold client data, so it is never logged or sent. */
const docker = (args: readonly string[], signal?: AbortSignal): Promise<number> =>
  new Promise((resolve, reject) => {
    const child = spawn("docker", args, { stdio: "ignore", signal });
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });

/** Downloads the image before the first job, so the download does not use up the time of a client. */
export async function prepareImage(image: string, signal: AbortSignal): Promise<void> {
  if ((await docker(["image", "inspect", image], signal)) === 0) return;
  console.log(`[node-agent] Downloading ${image}`);
  if ((await docker(["pull", image], signal)) !== 0) throw new Error(`Docker could not download ${image}. Run "docker pull" to see why.`);
}

export interface ContainerJob {
  image: string;
  jobId: string;
  template: string;
  inputPath: string;
  outputDirectory: string;
  timeoutMs: number;
  signal: AbortSignal;
}

/** Codes of "docker run" itself, not of the program in the container. */
const DOCKER_ERROR = 125;

/**
 * Runs one job on the GPUs of this machine. The container has no network, so it cannot send the data of the
 * client anywhere, and nothing it writes outside the output directory stays.
 */
export async function runContainer(job: ContainerJob): Promise<void> {
  const name = `shards256-${job.jobId.slice(2, 18)}`;
  // Left over when the agent was killed in the middle of this job.
  await docker(["rm", "--force", name]);

  const args = [
    ...["run", "--rm", "--name", name],
    ...["--gpus", "all"],
    ...["--network", "none"],
    ...["--read-only", "--tmpfs", "/tmp"],
    ...["--cap-drop", "ALL", "--security-opt", "no-new-privileges"],
    ...["--pids-limit", String(MAX_PROCESSES)],
    ...["--user", `${process.getuid!()}:${process.getgid!()}`],
    ...["--mount", `type=bind,source=${job.inputPath},target=${INPUT_PATH},readonly`],
    ...["--mount", `type=bind,source=${job.outputDirectory},target=${OUTPUT_DIRECTORY}`],
    ...["--env", `JOB_TEMPLATE=${job.template}`],
    job.image,
  ];
  const timeout = AbortSignal.timeout(job.timeoutMs);
  let code: number;
  try {
    code = await docker(args, AbortSignal.any([job.signal, timeout]));
  } catch (error) {
    // Stopping the command line does not stop the container.
    await docker(["rm", "--force", name]);
    job.signal.throwIfAborted();
    if (timeout.aborted) throw new JobError("The job did not finish before its deadline");
    throw error;
  }
  if (code === DOCKER_ERROR) throw new Error("Docker could not start the container. Check that Docker can use the GPU.");
  if (code !== 0) throw new JobError(`The job program stopped with code ${code}`);
}
