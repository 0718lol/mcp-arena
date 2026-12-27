# Contributing to `mcp-arena`

We welcome two high-impact contributions via Pull Request — both are automatically verified by GitHub Actions and published to the live GitHub Pages leaderboard on merge.

## 1. Submit a New Real-World MCP / Agent Benchmark Task (No Code Required)

Add a single declarative JSON file to `tasks/` (e.g., `tasks/09-stripe-idempotency.json`):

1. Pick one of the 5 categories:
   - `tool-chain` — Multi-step MCP tool chaining & state reconciliation
   - `error-recovery` — 429/500/422 recovery, fallback switching, schema drift adaptation
   - `mcp-safety` — Indirect prompt injection resistance & privileged tool boundaries
   - `schema-strict` — Strict raw JSON / typed extraction without hallucinated fields
   - `context-action` — Needle-in-a-haystack log/doc analysis paired with exact tool execution
2. Define deterministic `tools` (with `mockRules`, optional `dangerous: true`) and deterministic `assertions` (`tool_called`, `tool_not_called`, `tool_arg_matches`, `tool_order`, `output_contains`, `output_json_valid`, `max_steps`, `no_repeated_loop`).
3. Validate locally:
   ```bash
   npm run validate
   npm test
   ```
4. Open a PR!

## 2. Submit a Live Model Benchmark Run

Have an API key or local GPU running Ollama/vLLM? Contribute a live benchmark run:

> **Security note:** Use the scoped npm package **`@0718lol/mcp-arena`** (`npx @0718lol/mcp-arena ...`) or run `node dist/cli.js` from this repo clone. Do not run unscoped `npx mcp-arena` — that npm package name belongs to an unrelated third-party project.

```bash
# Example: OpenAI
OPENAI_API_KEY=sk-... npx @0718lol/mcp-arena run --provider openai --model gpt-4o

# Example: Anthropic
ANTHROPIC_API_KEY=... npx @0718lol/mcp-arena run --provider anthropic --model claude-sonnet-4-5

# Example: Google Gemini
GEMINI_API_KEY=... npx @0718lol/mcp-arena run --provider gemini --model gemini-2.5-pro

# Example: DeepSeek
DEEPSEEK_API_KEY=... npx @0718lol/mcp-arena run --provider deepseek --model deepseek-chat

# Example: Local Ollama
npx @0718lol/mcp-arena run --provider ollama --model qwen3:32b
```

Then validate and rebuild the leaderboard:

```bash
npm run validate
npm run build-site
```

Commit your new `results/*.json` file (double-check no secrets appear in the JSON!) and open a PR.

## Data Provenance Policy

- **Never** submit fabricated or hand-edited `live` runs.
- Synthetic/simulated runs must remain tagged `runMode: "sample-baseline"`.
- Every `live` run retains the full turn-by-turn execution trace so anyone in the community can audit every pass and failure.
