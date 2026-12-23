/** First line only, without URLs: an RPC error can quote the endpoint, which may carry a provider key. */
export const describeError = (error: unknown): string => {
  const message = error instanceof Error ? ("shortMessage" in error ? String(error.shortMessage) : error.message) : String(error);
  return message.split("\n")[0]!.replaceAll(/https?:\/\/\S+/g, "[url]");
};
