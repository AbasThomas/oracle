# ---- Build stage: install workspace deps and compile packages + API ----
FROM node:22-slim AS build
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

# Workspace manifests first so dependency layers cache independently of source.
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json turbo.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/agent-engine/package.json packages/agent-engine/package.json
COPY packages/simulation-engine/package.json packages/simulation-engine/package.json

RUN pnpm install --frozen-lockfile

COPY prisma ./prisma
COPY packages ./packages
COPY apps/api ./apps/api

RUN pnpm --filter @oracle/api prisma:generate \
 && pnpm -r --filter "@oracle/api..." run build

# ---- Runtime stage ----
# Copy the whole built workspace: node_modules (workspace links + prod deps),
# compiled dist output, and the generated Prisma client all resolve exactly
# as they did at build time. Image is larger than a pruned bundle but has no
# path/link fragility.
FROM node:22-slim AS runner
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app /app

# Some platforms ignore the image CMD and launch a conventional entry
# (node index.js / node server.js / npm start). Provide shims so those all
# resolve to the real Nest entrypoint.
RUN printf 'require("./apps/api/dist/main.js");\n' > index.js \
 && printf 'require("./apps/api/dist/main.js");\n' > server.js

EXPOSE 8080
CMD ["node", "apps/api/dist/main.js"]
