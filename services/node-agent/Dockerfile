# Node agent for a GPU server. Build it from the root of the repository:
#   docker build -f services/node-agent/Dockerfile -t shards256-node .
FROM docker:29-cli@sha256:cc8dfc3346c62e18fef4a763004e6a4a09edbe23c2796b5a531bc416fea27439 AS docker-cli

FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS dependencies
WORKDIR /app
# npm needs the package.json of every workspace to follow the lockfile.
COPY . .
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund --workspace=@shards256/node-agent

FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
ENV NODE_ENV=production
WORKDIR /app
# The agent starts every job in its own container, through the Docker socket of the server.
COPY --from=docker-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=dependencies /app/node_modules node_modules
COPY --chmod=755 package.json ./
COPY --chmod=755 packages/config packages/config
COPY --chmod=755 packages/contracts-sdk packages/contracts-sdk
COPY --chmod=755 packages/crypto packages/crypto
COPY --chmod=755 packages/types packages/types
COPY --chmod=755 services/node-agent services/node-agent
WORKDIR /app/services/node-agent
USER node
CMD ["node", "src/main.ts"]
