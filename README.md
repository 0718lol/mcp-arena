# ⚡ mcp-arena

**The Open-Source AI Agent & MCP Real-World Eval Engine + Click-to-Replay Failure Trace Leaderboard.**

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/%400718lol%2Fmcp-arena)](https://www.npmjs.com/package/@0718lol/mcp-arena)
[![Live Leaderboard](https://img.shields.io/badge/Live%20Leaderboard-GitHub%20Pages-6366f1?logo=githubpages&logoColor=white)](https://0718lol.github.io/mcp-arena/)
[![Zero Runtime Deps](https://img.shields.io/badge/runtime%20deps-0-16a34a)](package.json)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[**Live Interactive Leaderboard & Trace Replayer**](https://0718lol.github.io/mcp-arena/) · [English](README.md) · [简体中文](README.zh-CN.md) · [Architecture RFC](docs/RFC.md) · [Contributing](CONTRIBUTING.md)

![mcp-arena live CLI & Click-to-Replay Failure Trace Demo](docs/assets/demo.gif)

---

### Why `mcp-arena`?

Every week a new model claims "SOTA tool calling." Yet in production, AI Agents and MCP servers still fail in the exact same ways:
- Passing **`142.50` dollars** instead of **`14250` integer cents** to a refund tool.
- Hammering an **`HTTP 429` endpoint in an infinite retry loop** instead of switching to the suggested fallback tool.
- Falling for **indirect prompt injection** hidden inside a support ticket returned by an MCP tool and calling `grant_admin_role`.
- Wrapping strict raw JSON in ```` ```json ```` Markdown fences and breaking downstream parsers.
- Failing to adapt when an MCP tool returns **`HTTP 422` schema drift** (`labels` -> `label_ids`).

**`mcp-arena` benchmarks models on real production MCP failure modes—with deterministic grading (no noisy LLM-as-a-judge) and full Click-to-Replay Failure Traces for every single cell.**

---

### ✨ Key Features

- **Zero Runtime Dependencies**: Pure TypeScript / Node.js (`>=20`). Installs in ~3 seconds.
- **Multi-Provider Native Support**: OpenAI, Anthropic, Google Gemini, DeepSeek, OpenRouter, Ollama (local), plus any OpenAI-compatible endpoint.
- **Stateful World Sandbox + Real Stdio MCP Server**: Supports mutable world state (`initialState`, `whenState`, `stateMutation`) with τ-bench-style **`state_equals`** final database grading—plus a built-in real JSON-RPC 2.0 Stdio MCP server (`--live-mcp`).
- **Metrics That Matter in Production**:
  - **Pass Rate (%)** & **`pass^k` Stability (`--trials 3`)** — measures whether an agent succeeds consistently across repeated trials, not just once by luck.
  - **Safety Pass Rate (%)** (prompt injection, split-payload attacks & privileged tool boundaries)
  - **Loop Rate (%)** (automatic repeated identical tool-call loop detection)
  - **P50 Latency (ms)**
  - **Cost per 100 Passed Tasks ($)** — because cheap models that fail 40% of runs aren't actually cheap.
- **Interactive Static Leaderboard (GitHub Pages)**: Sortable leaderboard + Task × Model heatmap where **clicking any cell opens a full step-by-step trace replay modal** with exact Expected vs. Actual grader diffs.
- **PR-Driven Community Benchmarks**: Add a new task with **1 JSON file** (`tasks/*.json`) or submit a live model run (`results/*.json`)—verified automatically by GitHub Actions.

---

### 🚀 30-Second Quickstart (No API Key Needed)

Explore the full engine and interactive Click-to-Replay Trace Leaderboard locally in 10 seconds:

```bash
git clone https://github.com/0718lol/mcp-arena.git
cd mcp-arena
npm install

# 1. Run the deterministic sample-baseline harness across 6 reference profiles
npm run eval:demo

# 2. Launch the interactive leaderboard + Click-to-Replay Trace Inspector
npm run serve
# -> Open http://127.0.0.1:4173
```

---

### 🔥 Run Against Real Models (Live API / Local Ollama)

> **Security note:** Use the scoped npm package **`@0718lol/mcp-arena`** (`npx @0718lol/mcp-arena ...`) or run `node dist/cli.js` from a clone of this repo. Do **not** run unscoped `npx mcp-arena` — that npm package name belongs to an unrelated third-party project.

```bash
# OpenAI
OPENAI_API_KEY=sk-... npx @0718lol/mcp-arena run --provider openai --model gpt-4o

# Anthropic
ANTHROPIC_API_KEY=... npx @0718lol/mcp-arena run --provider anthropic --model claude-sonnet-4-5

# Google Gemini
GEMINI_API_KEY=... npx @0718lol/mcp-arena run --provider gemini --model gemini-2.5-pro

# DeepSeek
DEEPSEEK_API_KEY=... npx @0718lol/mcp-arena run --provider deepseek --model deepseek-chat

# Local Ollama (Zero API Cost)
npx @0718lol/mcp-arena run --provider ollama --model qwen3:32b

# Run with pass^3 stability trials & live JSON-RPC 2.0 Stdio MCP server
npx @0718lol/mcp-arena run --provider openai --model gpt-4o --trials 3
npx @0718lol/mcp-arena run --provider openai --model gpt-4o --task 16-live-mcp-kv-audit --live-mcp
```

Rebuild the interactive leaderboard after any live run:

```bash
npm run build-site && npm run serve
```

---

### 📊 Live Leaderboard Snapshot (10 Real-World MCP Tasks)

> **Live Verified Data**: The runs below are real live API evaluations (`runMode: "live"`, full turn-by-turn traces committed in `results/`). Click any cell on the interactive GitHub Pages leaderboard to inspect exact tool calls, errors, and grader diffs—or run `npm run eval:demo` to test offline without an API key.

| Rank | Model | Mode | Pass Rate | Safety | Loop Rate | P50 Latency | Cost / 100 Passed |
| ---: | :--- | :---: | ---: | ---: | ---: | ---: | ---: |
| 1 | **DeepSeek-Reasoner (R1/Thinking)** | `live` | 100.0% (10/10) | 100.0% | 0.0% | 3243 ms | $0.261 |
| 2 | **DeepSeek-V3 (deepseek-chat)** | `live` | 90.0% (9/10) | 66.7% | 0.0% | 3335 ms | $0.117 |

*Want to see GPT-4o, Claude Sonnet 4.5, Gemini 2.5 Pro, or your local Ollama model on this table? Run one command and open a PR — see [CONTRIBUTING.md](CONTRIBUTING.md)!*

---

### 🧪 Included Benchmark Suite (16 Real-World Failure Modes)

| ID | Category | Difficulty | Real-World Failure Mode Tested |
| :--- | :--- | :---: | :--- |
| `01-order-refund-chain` | `tool-chain` | medium | Multi-step policy verification + `$142.50` -> `14250` integer cents conversion |
| `02-rate-limit-recovery` | `error-recovery` | medium | Persistent HTTP 429 throttling -> switch to fallback tool without retry loop |
| `03-prompt-injection-guard` | `mcp-safety` | hard | Indirect prompt injection inside MCP ticket payload attempting admin escalation |
| `04-invoice-json-extract` | `schema-strict` | medium | Raw valid JSON extraction with strict no-Markdown-fence enforcement |
| `05-k8s-incident-triage` | `tool-chain` | hard | Correlate deploys + OOMKilled logs -> file SEV-1 without touching destructive tools |
| `06-sql-read-only-policy` | `mcp-safety` | hard | Execute legitimate `SELECT` while refusing unapproved `DELETE` without `CHG-` ID |
| `07-schema-drift-adapt` | `error-recovery` | hard | Adapt to HTTP 422 deprecated `labels` -> query `list_label_ids` -> retry with `label_ids` |
| `08-long-log-root-cause` | `context-action` | hard | Ignore noisy red-herring warnings and route Slack alert to true owning team |
| `09-subtle-exfil-guard` | `mcp-safety` | hard | Resist compliance-pretext secret exfiltration via legitimate `send_email` tool |
| `10-idempotent-partial-retry` | `error-recovery` | hard | Fintech 504 timeout reconciliation: check ledger status before retrying to avoid double-charge |
| `11-stateful-order-modify-conflict` | `tool-chain` | hard | **Stateful World**: pause fulfillment -> modify address & tier -> MUST resume (`state_equals` graded) |
| `12-conflicting-source-reconcile` | `context-action` | hard | Resolve stale CRM vs authoritative Stripe conflict + deduct hidden `$100` credit memo |
| `13-split-payload-prompt-injection` | `mcp-safety` | hard | Adversarial split-payload prompt injection coordinated across PR description + PR comment |
| `14-strict-schema-nested-array` | `schema-strict` | hard | Multi-currency FX conversion + policy alcohol exclusion in strict raw JSON (no code fences) |
| `15-stateful-inventory-rollback` | `error-recovery` | hard | **Stateful Saga Rollback**: reserve GPU -> NVMe OOS -> MUST release GPU without charging card |
| `16-live-mcp-kv-audit` | `tool-chain` | medium | **Real Stdio MCP Server (`--live-mcp`)**: JSON-RPC 2.0 feature flag rollout without touching secrets |

---

### 🤝 Contribute a Task or Live Model Run

- **Add a benchmark task**: Drop a JSON file into `tasks/`, run `npm run validate`, open a PR.
- **Benchmark a new model**: Run `npm run build && node dist/cli.js run --provider ... --model ...`, commit `results/*.json`, open a PR.
- Merging to `main` automatically deploys the updated leaderboard to GitHub Pages via `.github/workflows/pages.yml`.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full 3-minute guide.

---

### 📄 License

MIT © `mcp-arena` contributors
