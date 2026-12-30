import { createHash } from "node:crypto";
import { createReadStream, openAsBlob } from "node:fs";
import { mkdir, open, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describeError } from "@shards256/config";
import { jobMarketAbi } from "@shards256/contracts-sdk";
import { equalHex, hashManifest, hashReceipt, nodeSigningKey, openPayload, sealPayload, signHybrid } from "@shards256/crypto";
import type { Hex, InputBinding, NodeJob, PayloadDownload, PayloadManifest, ReceiptBody } from "@shards256/types";
import type { PublicClient } from "viem";
import { getSigned, postSigned, readMaxFileBytes, type ApiOptions } from "./api-client.ts";
import { OUTPUT_FILE, runContainer } from "./container.ts";
import { JobError } from "./job-error.ts";
import type { NodeKeySet } from "./keystore.ts";
import type { Outbox } from "./outbox.ts";

/** Time kept before the deadline to encrypt the result and sign the receipt. */
const RESERVED_SECONDS = 10;
const DOWNLOAD_TIMEOUT_MS = 5 * 60_000;
/** JobMarket.Status.Open */
const STATUS_OPEN = 1;

export interface ActiveKeys {
  keySet: NodeKeySet;
  attestationHash: Hex;
}

export interface JobOptions {
  api: ApiOptions;
  chain: PublicClient;
  jobMarket: Hex;
  image: string;
  outbox: Outbox;
  /** Holds the decrypted data of the running job, and nothing else. */
  workDirectory: string;
  openEncryptionKey: (mlkemKeyHash: Hex) => Promise<Uint8Array>;
}

const nowSeconds = (): number => Math.floor(Date.now() / 1000);

/** Writes chunks to a new file that only this account can read. */
async function writeChunks<Result>(path: string, work: (write: (chunk: Uint8Array) => Promise<void>) => Promise<Result>): Promise<Result> {
  const file = await open(path, "wx", 0o600);
  try {
    return await work(async (chunk) => {
      await file.writeFile(chunk);
    });
  } finally {
    await file.close();
  }
}

/** Reads the job from the contract, because the API could name another input or client. Null when it is not open any more. */
async function readOnchainJob({ chain, api, jobMarket }: JobOptions, jobId: Hex) {
  const job = await chain.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "getJob", args: [jobId] });
  if (!equalHex(job.operator, api.operator)) throw new JobError("The job belongs to another operator");
  return job.status === STATUS_OPEN ? job : null;
}

type OnchainJob = NonNullable<Awaited<ReturnType<typeof readOnchainJob>>>;

/** The manifest must be the one the client paid for. That also proves the key for the result. */
function checkInput({ api, jobMarket }: JobOptions, job: OnchainJob, manifest: PayloadManifest): InputBinding {
  if (!equalHex(hashManifest(manifest), job.payloadHash)) throw new Error("The API sent another input than the one recorded onchain");
  const { binding } = manifest;
  if (
    binding.purpose !== "input" ||
    binding.chainId !== api.chainId ||
    !equalHex(binding.jobMarket, jobMarket) ||
    !equalHex(binding.poolId, job.poolId) ||
    !equalHex(binding.client, job.client)
  ) {
    throw new JobError("The input was encrypted for another job");
  }
  return binding;
}

async function downloadInput(url: string, path: string, signal: AbortSignal): Promise<void> {
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  if (signal.aborted) controller.abort(signal.reason);
  else signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error("Download timed out")), DOWNLOAD_TIMEOUT_MS);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok || !response.body) throw new Error(`Storage answered ${response.status} to the download of an input`);
    const reader = response.body.getReader();
    await writeChunks(path, async (write) => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) await write(value);
      }
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

async function decryptInput(options: JobOptions, manifest: PayloadManifest, payloadHash: Hex, ciphertextPath: string, inputPath: string): Promise<void> {
  const recipientSecretKey = await options.openEncryptionKey(manifest.recipientKeyHash);
  const ciphertext = await openAsBlob(ciphertextPath);
  try {
    await writeChunks(inputPath, (write) => openPayload({ ciphertext, manifest, expectedManifestHash: payloadHash, recipientSecretKey, write }));
  } catch {
    throw new JobError("The input could not be decrypted");
  } finally {
    recipientSecretKey.fill(0);
  }
}

async function checkOutput(path: string, maxBytes: number): Promise<void> {
  const size = await stat(path).then(
    (entry) => (entry.isFile() ? entry.size : null),
    () => null,
  );
  if (size === null) throw new JobError("The job program wrote no result");
  if (size > maxBytes) throw new JobError(`The result is larger than ${maxBytes} bytes`);
}

export const BUILTIN_RUNNER_IMAGE = "builtin";

async function runBuiltinJob(inputPath: string, outputPath: string, jobId: Hex, template: string, signal: AbortSignal): Promise<void> {
  const hash = createHash("sha256");
  let inputBytes = 0;
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(inputPath);
    const onAbort = () => {
      stream.destroy(signal.reason instanceof Error ? signal.reason : new Error("Aborted"));
    };
    if (signal.aborted) {
      onAbort();
      reject(signal.reason ?? new Error("Aborted"));
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    stream.on("data", (chunk) => {
      const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      inputBytes += buffer.byteLength;
      hash.update(buffer);
    });
    stream.on("end", () => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    });
    stream.on("error", (err) => {
      signal.removeEventListener("abort", onAbort);
      reject(err);
    });
  });
  const report = {
    jobId,
    template,
    runner: "shards256-node-agent-builtin",
    inputBytes,
    inputSha256: `0x${hash.digest("hex")}`,
    completedAt: new Date().toISOString(),
  };
  await writeFile(outputPath, JSON.stringify(report, null, 2), { encoding: "utf8", mode: 0o600, signal });
}

/** Runs one job from the encrypted input to a signed receipt in the outbox. */
async function runJob(options: JobOptions, keys: ActiveKeys, { jobId, started }: NodeJob, signal: AbortSignal): Promise<void> {
  const { api, jobMarket, outbox, image, workDirectory: directory } = options;
  const job = await readOnchainJob(options, jobId);
  if (!job) return;
  // The API takes a failure only for a job that was started.
  if (!started) await postSigned(api, keys.keySet, `/node/jobs/${jobId}`, { status: "started" });
  const [maxFileBytes, input] = await Promise.all([
    readMaxFileBytes(api),
    getSigned<PayloadDownload>(api, keys.keySet, `/node/jobs/${jobId}/input`),
  ]);
  const binding = checkInput(options, job, input.manifest);

  const ciphertextPath = join(directory, "input.enc");
  const inputPath = join(directory, "input");
  const outputDirectory = join(directory, "output");
  const outputPath = join(outputDirectory, OUTPUT_FILE);
  await mkdir(outputDirectory);
  await downloadInput(input.downloadUrl, ciphertextPath, signal);
  await decryptInput(options, input.manifest, job.payloadHash, ciphertextPath, inputPath);

  const startedAt = nowSeconds();
  const timeoutSeconds = Number(job.deadline) - RESERVED_SECONDS - startedAt;
  if (timeoutSeconds <= 0) throw new JobError("There was not enough time left before the deadline");
  if (image === BUILTIN_RUNNER_IMAGE) {
    await runBuiltinJob(inputPath, outputPath, jobId, binding.template, signal);
  } else {
    await runContainer({ image, jobId, template: binding.template, inputPath, outputDirectory, timeoutMs: timeoutSeconds * 1000, signal });
  }
  const gpuSeconds = Math.max(1, nowSeconds() - startedAt);
  await checkOutput(outputPath, maxFileBytes);

  const { resultPath } = await outbox.createDraft(jobId);
  const source = await openAsBlob(outputPath);
  const manifest = await writeChunks(resultPath, (write) =>
    sealPayload({
      source,
      recipientPublicKey: binding.resultPublicKey,
      binding: { purpose: "result", chainId: api.chainId, jobMarket, jobId },
      write,
    }),
  );
  const body: ReceiptBody = {
    chainId: api.chainId,
    jobMarket,
    jobId,
    poolId: job.poolId,
    operator: api.operator,
    inputHash: job.payloadHash,
    outputHash: hashManifest(manifest),
    attestationDigest: keys.attestationHash,
    gpuSeconds,
    startedAt,
    finishedAt: nowSeconds(),
  };
  const signature = await signHybrid(hashReceipt(body), nodeSigningKey(keys.keySet.secrets));
  await outbox.add(jobId, { manifest, receipt: { body, signature } });
  console.log(`[node-agent] Job ${jobId}: finished in ${gpuSeconds} s`);
}

/** Removes decrypted data, also what is left after the agent was killed. */
export const clearWork = ({ workDirectory }: JobOptions): Promise<void> => rm(workDirectory, { recursive: true, force: true });

/**
 * Runs the open jobs of this operator, one after the other: each one gets the whole GPU. Returns what stopped
 * a job that will be tried again.
 */
export async function runOpenJobs(options: JobOptions, keys: ActiveKeys, signal: AbortSignal): Promise<string | null> {
  const jobs = await getSigned<NodeJob[]>(options.api, keys.keySet, "/node/jobs");
  let problem: string | null = null;
  for (const job of jobs) {
    if (signal.aborted) break;
    // Finished, but the API does not know it yet.
    if (await options.outbox.has(job.jobId)) continue;

    try {
      await clearWork(options);
      await mkdir(options.workDirectory, { recursive: true, mode: 0o700 });
      await runJob(options, keys, job, signal);
    } catch (error) {
      if (!(error instanceof JobError)) {
        if (!signal.aborted) problem = `Job ${job.jobId}: will try again. ${describeError(error)}`;
        continue;
      }
      console.error(`[node-agent] Job ${job.jobId}: failed. ${error.message}`);
      await postSigned(options.api, keys.keySet, `/node/jobs/${job.jobId}`, { status: "failed", reason: error.message });
    } finally {
      await clearWork(options);
    }
  }
  return problem;
}
