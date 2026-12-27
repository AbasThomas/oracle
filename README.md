# ORACLE

**Put a decision on trial before you make it.**

Ask one AI about a big decision and you get one confident answer. ORACLE gives the decision to seven agents instead. Five investigate it, two of them attack what the others found, a Judge rules on what survives, and a Simulator maps the futures it could lead to. Then you change the assumptions and see what happens.

[![Watch the 92-second film](docs/images/film.jpg)](submission-film/ORACLE_Launch_Film.mp4)

**[Try it live](https://web-nu-sepia-16.vercel.app)** · **[Watch the film](submission-film/ORACLE_Launch_Film.mp4)** · **[Run it yourself](#run-it-yourself)** (no API keys needed)

> The live backend runs on a free host that sleeps when idle, so the first request can take a minute. Each account can start five investigations an hour.

## How it works

### 1. Investigate
Five specialists each study the decision from one angle and file findings: opportunities, risks, weaknesses and assumptions.

![Seven agents around a decision, each with its findings](docs/images/investigate.jpg)

### 2. Debate
The Skeptic and Red Team challenge those findings. The specialist answers. The challenger then says whether that settled it, so ORACLE knows which disputes survived.

![The agents seated around a table, with the transcript beside them](docs/images/debate.jpg)

### 3. Verdict
The Judge weighs the findings, the arguments and the evidence, and picks one of five rulings: *proceed*, *proceed with conditions*, *reconsider*, *do not proceed* or *insufficient evidence*. Its reasons link back to the findings and arguments behind them.

![The Judge's ruling: proceed with conditions](docs/images/verdict.jpg)

### 4. Futures
The decision branches into optimistic, baseline and adverse futures. Change a number, such as starting customers from 200 to 120, and a new branch shows what moved and why.

![A new future branching from the baseline after an assumption changed](docs/images/futures.jpg)

*Screens show the built-in example data.*

## Meet the agents

| Agent | Job |
|---|---|
| **Strategist** | Finds the opportunities and possible paths |
| **Skeptic** | Challenges the assumptions |
| **Red Team** | Looks for how it fails |
| **Researcher** | Gathers outside evidence and says when there is none |
| **Advocate** | Builds the strongest case for it |
| **Judge** | Weighs everything and gives the verdict |
| **Simulator** | Sets up the futures to explore |

ORACLE itself hosts: it briefs the specialists, runs the debate and answers your questions afterwards.

## How ORACLE uses AI

- **Language models.** Every agent is a separate model call with its own role and instructions. A router works through Google Gemini, FreeAI, Groq and Hugging Face in order, using whichever have keys. If one hits a limit or goes down, the next takes over.
- **Structured output.** Agents must reply in a fixed format, checked with Zod. A reply that doesn't fit is retried or rejected, so broken output never reaches the screen.
- **Evidence.** With a Tavily key, the Researcher searches the web and is told to cite only what it found. With no sources, it marks its claims as unverified.
- **Voices.** Agents speak with Kokoro, an open text-to-speech model that runs in your browser.

## What makes it different

- **Disagreement is built in.** Two agents exist to attack the others, and unresolved disputes are passed to the Judge as unresolved.
- **The AI doesn't do the maths.** Models propose the assumptions. A deterministic engine calculates revenue, costs, profit and break-even, so the same inputs always give the same result.
- **It explains the change.** When you branch a future, ORACLE reruns the simulation one input at a time to show how much each change mattered.
- **It can say "I don't know".** *Insufficient evidence* is a real verdict, and decisions without usable numbers get written scenarios instead of invented figures.
- **It survives interruptions.** Every step is saved, so an investigation picks up where it stopped after a crash, a restart or a refresh.

## Architecture

```mermaid
flowchart LR
  U[You] --> W[Web app<br/>Next.js]
  W -- REST --> A[API<br/>NestJS]
  A -- live progress --> W
  A --> P[(PostgreSQL)]
  A --> O[Orchestrator]
  O --> S[5 specialists] --> D[Debate] --> J[Judge] --> F[Simulator]
  S & D & J & F --> R[Model router]
  R --> G[Gemini / FreeAI / Groq / Hugging Face]
  S --> T[Tavily search]
  F --> E[Simulation engine]
```

| Part | Built with |
|---|---|
| `apps/web` | Next.js 15, React 19, Tailwind CSS, TanStack Query, React Flow |
| `apps/api` | NestJS, Prisma, PostgreSQL, server-sent events, cookie-based sign-in |
| `packages/agent-engine` | Agents, prompts, debate, verdict and the model router |
| `packages/simulation-engine` | The deterministic business simulation |
| `packages/contracts`, `packages/shared` | Types and schemas shared by the web app and API |

## Run it yourself

You need Node.js 20 or newer, pnpm 9 and Docker.

```bash
git clone https://github.com/AbasThomas/oracle.git
cd oracle
pnpm install
cp .env.example .env

docker compose up -d
pnpm exec prisma migrate deploy
pnpm exec prisma generate

pnpm dev
```

Open <http://localhost:3000>, create an account and enter a decision.

**No keys? It still works.** Without an AI key, ORACLE uses built-in example answers, so you can go through the whole journey offline. The answers are the same style for every decision.

**For real answers**, add at least one key to `.env` and restart:

| Variable | Gives you |
|---|---|
| `GOOGLE_API_KEY` | Google Gemini, tried first |
| `GROQ_API_KEY` | Groq |
| `HF_API_KEY` | Hugging Face |
| `TAVILY_API_KEY` | Web evidence for the Researcher |

Every other setting is explained in [`.env.example`](.env.example).

## Tests

```bash
pnpm -r --filter "./packages/*" build
pnpm -r test
pnpm -r typecheck
```

57 tests cover the agents, debate, verdict, simulation, branching, resuming and accounts. None need a database or an API key.

## Limits today

- The simulation models subscription-style businesses. Other decisions get written scenarios without calculated numbers.
- Verdicts are only as good as what you tell ORACLE and the evidence it finds. They are a way to think a decision through, not professional advice.
- There is no password reset yet.

## Credits

[orb-ui](https://www.npmjs.com/package/orb-ui) for the orbs, [Kokoro](https://www.npmjs.com/package/kokoro-js) for the voices, [React Flow](https://reactflow.dev) for the futures map and Hanken Grotesk for the type.
