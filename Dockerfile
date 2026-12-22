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

# ---- Runtime stage: production deps + built output only ----
FROM node:22-slim AS runner
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app
ENV NODE_ENV=production

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/agent-engine/package.json packages/agent-engine/package.json
COPY packages/simulation-engine/package.json packages/simulation-engine/package.json

RUN pnpm install --prod --frozen-lockfile

# Built package outputs (workspace deps resolve to packages/*/dist).
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/packages/agent-engine/dist packages/agent-engine/dist
COPY --from=build /app/packages/simulation-engine/dist packages/simulation-engine/dist

# API build output (includes generated Prisma client assets under dist/generated).
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/src/generated apps/api/src/generated

EXPOSE 8080
CMD ["node", "apps/api/dist/main.js"]
