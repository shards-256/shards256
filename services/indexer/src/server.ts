import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { INDEXER_ENDPOINTS } from "./index.ts";

const PORT = Number(process.env.PORT ?? 4000);

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function handleRequest(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true, service: "indexer", endpoints: INDEXER_ENDPOINTS });
    return;
  }

  sendJson(res, 501, {
    error: "Indexer route not implemented yet",
    path: url.pathname,
  });
}

const server = createServer(handleRequest);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[indexer] listening on http://0.0.0.0:${PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
