# ORACLE

Multi-agent decision intelligence. Submit a decision; a team of specialized AI agents
investigates it, debates findings, and simulates alternative futures you can branch and compare.

## Stack

- **Web** — Next.js 15 (App Router), React 19, Tailwind CSS, TanStack Query, React Hook Form + Zod, React Flow
- **API** — NestJS, Prisma, PostgreSQL, JWT auth (httpOnly cookies), SSE event stream
- **Packages** — `@oracle/contracts` (shared Zod schemas/types), `@oracle/shared` (constants/errors),
  `@oracle/agent-engine` (AI providers, prompts, specialist agents, Judge, Simulator, debate),
  `@oracle/simulation-engine` (deterministic business simulation)
- **Infra** — Docker Compose (PostgreSQL 16, Redis 7), pnpm workspaces + Turborepo

## Pipeline

`POST /analyses/:id/start` runs the full investigation in the background:

1. **Planning** — analysis row moves to `PLANNING`.
2. **Specialists** — Strategist, Skeptic, Red Team, Advocate and Researcher run in parallel;
   each produces Zod-validated structured findings persisted as `Finding`/`Evidence` rows.
3. **Debate** — Skeptic challenges findings (round 1); challenged agents defend (round 2).
   Messages persist as `DebateMessage`.
4. **Judge** — synthesizes findings + debate into a `Verdict` (summary, assessment,
   strengths/weaknesses/risks/opportunities, recommendations, confidence).
5. **Simulator** — generates OPTIMISTIC / BASELINE / ADVERSE `Scenario`s; each runs through the
   deterministic simulation engine and persists a `SimulationRun`.

Progress is streamed over SSE (`GET /analyses/:id/events`) with a snapshot-on-connect for
recovery, and polled via `GET /analyses/:id`. Cancellation is honored between stages.

## Quick start

```bash
# 1. Install
pnpm install

# 2. Environment
cp .env.example .env   # then edit secrets

# 3. Database (requires Docker)
docker compose up -d
pnpm --filter @oracle/api prisma:migrate   # applies prisma/migrations

# 4. Run
pnpm dev    # web → http://localhost:3000, api → http://localhost:8080
```

Notes:

- `DATABASE_URL` can point at any Postgres — the docker-compose instance publishes on host
  port **5433**, but a local install on 5432 works too (`pnpm --filter @oracle/api prisma:deploy`
  applies migrations to whatever `DATABASE_URL` resolves to).
- The API port defaults to **8080**; the web app proxies `/api/v1/*` to it via
  `apps/web/.env.local` (`API_URL`).
- Auth uses httpOnly JWT cookies — no tokens in localStorage.

## AI providers

The pipeline runs fully offline on the deterministic **mock provider** when no key is
configured — fixtures produce realistic structured output for every agent, so the whole
flow (agents → debate → verdict → scenarios → simulation → report) can be demoed and tested
without credentials.

To use real models, set in `.env`:

```bash
GROQ_API_KEY=...          # Groq OpenAI-compatible endpoint
AI_PROVIDER=groq          # or leave empty — auto-detects the key
MODEL_SPECIALIST=...      # default openai/gpt-oss-20b
MODEL_JUDGE=...           # default openai/gpt-oss-120b
MODEL_SIMULATOR=...

SEARCH_PROVIDER=tavily    # optional external evidence for the Researcher
TAVILY_API_KEY=...
```

If `AI_PROVIDER=groq` is set but `GROQ_API_KEY` is empty, the engine logs a warning and falls
back to the mock provider.

## Structure

```
apps/web        Next.js frontend (landing, auth, dashboard, decisions, analysis workspace,
                verdict / debate / scenario explorer / report pages)
apps/api        NestJS backend (auth, users, decisions, analyses, orchestration,
                agents, findings, debate, verdicts, scenarios, events/SSE, reports)
packages/contracts        Zod schemas + shared types used by both apps
packages/shared           Constants (agent types, statuses, cookie names), errors, utils
packages/agent-engine     AIProvider abstraction (Groq/mock), prompts, 5 specialist agents,
                          JudgeAgent, SimulatorAgent, debate schemas, fixtures
packages/simulation-engine Deterministic business simulation (revenue/churn/profit, break-even)
prisma/          schema.prisma + migrations (source of truth for the DB)
docker-compose.yml  postgres + redis
```

## API

Base path `/api/v1`. Auth endpoints: `POST /auth/register`, `POST /auth/login`,
`POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`.
Decisions and analyses CRUD under `/decisions` and `/analyses`
(`POST /analyses/:id/start`, `POST /analyses/:id/cancel`; creation is rate-limited per user).
Read models: `/analyses/:id/agents|findings|evidence|debate|verdict|scenarios|report`,
`POST /scenarios/:id/branches`, `POST /analyses/:id/compare`, SSE at `GET /analyses/:id/events`.

## Tests

```bash
pnpm -r test        # tsx --test suites (agent-engine, simulation-engine, api)
pnpm -r typecheck   # TypeScript across all packages
```

API tests use mocked Prisma clients — no database required. Groq provider retries transient
failures (429/5xx/timeouts) with exponential backoff; tune via `GROQ_TIMEOUT_MS` and
`GROQ_HTTP_RETRIES`. `JWT_SECRET` must be a strong value (>=16 chars) when `NODE_ENV=production`;
the API refuses to boot otherwise.

## Roadmap

- **Phase 1** — monorepo, DB, auth, decision creation, analysis lifecycle shell, SSE transport.
- **Phase 2** — agent engine: provider abstraction, structured outputs, orchestrator, specialists.
- **Phase 3** — debate engine + Judge verdict.
- **Phase 4** — simulation engine, scenario generation, branching UI (React Flow), comparison.
- **Phase 5** — reports, retries/cancellation hardening, tests.
- Next — real-provider tuning, richer simulation models, deployment.
