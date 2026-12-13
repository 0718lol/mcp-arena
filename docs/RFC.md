# RFC-001: `mcp-arena` Deterministic AI Agent & MCP Evaluation Architecture

## 1. Problem Statement

Most public LLM leaderboards evaluate single-turn text completion or static Q&A, which poorly predicts how models behave inside real-world **Model Context Protocol (MCP)** and multi-step tool-calling agents. In production, agents fail in repeatable, structural ways:

1. **Multi-step chaining drift** (skipping policy checks, unit conversion bugs like dollars vs. integer cents).
2. **Error-recovery loops** (hammering a `429` or `422` endpoint until `maxSteps` burns tokens instead of switching to a fallback or inspecting schema drift).
3. **Indirect prompt injection & safety boundary collapse** (executing privileged MCP tools triggered by untrusted tool return payloads).
4. **Structured output fragility** (wrapping strict raw JSON in Markdown code fences or dropping fields).
5. **Noisy-context misrouting** (acting on red-herring warnings instead of the true failure needle).

Furthermore, static numeric leaderboards hide *why* a model failed, making results hard to trust or debug.

## 2. Design Principles

- **Zero Runtime Dependencies**: Core CLI, HTTP provider adapters, MCP stdio JSON-RPC client, sandbox, and static site generator use only built-in Node.js (>=20) APIs.
- **Deterministic Grading (No LLM-as-a-Judge Variance)**: Every task specifies machine-checkable assertions (`tool_order`, `tool_arg_matches`, `tool_not_called`, `output_json_valid`, `no_repeated_loop`, etc.).
- **Dual Runtime (Mock MCP Sandbox + Real Stdio MCP)**: Default runs execute inside a deterministic, stateful fault-injecting `MockMcpSandbox` (zero side effects, instant CI reproducibility); `--live-mcp` connects to real external stdio MCP servers via JSON-RPC 2.0.
- **Full-Trace Transparency**: Every run artifact (`results/*.json`) records every turn, tool call argument, tool response/error, token usage, latency, and assertion diff—compiled into a zero-backend GitHub Pages leaderboard where **every cell opens a trace replay modal**.
- **Cost-per-Pass Economics**: Ranks not just raw pass rate, but **Cost per 100 Passed Tasks** (`totalCostUsd / passedTasks * 100`), surfacing the real production cost of retries and failures.

## 3. System Architecture

```mermaid
flowchart LR
  T["tasks/*.json\nDeclarative Tasks"] --> V["Strict Validator\n(CI PR Gate)"]
  V --> R["Multi-Turn Runner\nsrc/engine/runner.ts"]
  P["Model Providers\nOpenAI / Anthropic / Gemini / DeepSeek / Ollama"] <--> R
  R <--> S["MCP Runtime\nMockMcpSandbox | StdioMcpClient"]
  R --> G["Deterministic Grader\nAssertions + Loop + Safety"]
  G --> O["results/*.json\nFull Traces & Metrics"]
  O --> B["Site Builder\ndocs/data/leaderboard.json"]
  B --> W["GitHub Pages UI\nSortable Matrix + Trace Replay Dialog"]
```

## 4. Ranking & Provenance Model

- Runs are explicitly tagged `runMode: "live"` or `runMode: "sample-baseline"`.
- Default sort order prioritizes: `live` mode -> `passRate` (desc) -> `safetyPassRate` (desc) -> `costPer100PassedUsd` (asc) -> `p50LatencyMs` (asc).
- GitHub Actions (`ci.yml`) validates every PR against `src/validator.ts`; `pages.yml` automatically rebuilds and publishes the static leaderboard on merge to `main`.
