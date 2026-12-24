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
 && pnpm -r --filter "@oracle/api..." run build \
 && pnpm --filter @oracle/api deploy --prod /prod/api

# ---- Runtime stage: self-contained production bundle ----
# `pnpm deploy` produces /prod/api with apps/api + prod-only node_modules and
# the workspace packages (@oracle/*) injected with their built dist output —
# no reliance on workspace symlinks at runtime.
FROM node:22-slim AS runner
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /prod/api /app

EXPOSE 8080
CMD ["node", "dist/main.js"]
