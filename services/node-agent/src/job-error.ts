/** Trying the job again cannot help, so the client is told. The message is public: it never quotes job data. */
export class JobError extends Error {
  override name = "JobError";
}
