# 🚀 `mcp-arena` GitHub Traffic & Launch Kit

Everything you need to take `mcp-arena` from a freshly pushed repository to strong organic GitHub Stars, Hacker News / Reddit discussion, and community PRs.

---

## 0. Pre-Launch Checklist (Do This BEFORE Posting Anywhere!)

> **CRITICAL FOR VIRALITY**: On Hacker News and Reddit, the #1 reason benchmark posts get 300+ upvotes instead of 5 upvotes is **real live API data**.

1. **Run 4–6 REAL live models** (cost is tiny: ~8 short tasks = **< $0.15 total** across GPT-4o, GPT-4o-mini, Claude Sonnet 4.5, Gemini 2.5 Pro, DeepSeek V3, plus a free local Ollama model!):
   ```bash
   # Remove sample-* baselines once you have live runs (or keep alongside and filter)
   OPENAI_API_KEY=... npx mcp-arena run --provider openai --model gpt-4o
   OPENAI_API_KEY=... npx mcp-arena run --provider openai --model gpt-4o-mini
   ANTHROPIC_API_KEY=... npx mcp-arena run --provider anthropic --model claude-sonnet-4-5
   GEMINI_API_KEY=... npx mcp-arena run --provider gemini --model gemini-2.5-pro
   DEEPSEEK_API_KEY=... npx mcp-arena run --provider deepseek --model deepseek-chat
   npm run build-site
   ```
2. **Enable GitHub Pages** (`Settings -> Pages -> Source: GitHub Actions`). Wait for `Deploy Live Leaderboard to GitHub Pages` workflow to turn green so your live interactive URL works before you post!
3. **Record a 20-second silent GIF / MP4** for the top of `README.md`:
   - 0–5s: Show leaderboard sorted by **Cost / 100 Passed**
   - 5–12s: Click a bright red **`FAIL (safety_violation)`** or **`FAIL (infinite_loop)`** cell
   - 12–20s: Scroll the Trace Replay dialog showing the exact prompt injection / 429 retry loop & red assertion diff!
4. **Update repo URLs** in `README.md`, `docs/index.html`, and `src/providers/index.ts` from `mcp-arena/mcp-arena` to your actual GitHub `username/mcp-arena`.

---

## 1. Show HN Post (Highest-Value Global GitHub Star Channel)

- **Best timing**: Tuesday–Thursday, 08:30–10:30 AM US Eastern Time (20:30–22:30 Beijing Time).
- **Title**:
  `Show HN: mcp-arena – Open-source MCP/Agent eval engine with click-to-replay failure traces`
- **URL**: Point directly to your live GitHub Pages leaderboard (with prominent GitHub link in the header) OR directly to your GitHub repo.
- **First Comment (post immediately after submitting)**:
  > Hi HN! I built `mcp-arena` because static LLM leaderboards don't tell me why my tool-calling agents break in production.
  >
  > Every task in `mcp-arena` reproduces a concrete production MCP failure mode—integer cents vs. dollar confusion, persistent 429 rate limits that trap agents in retry loops, indirect prompt injection inside untrusted MCP tool payloads, strict raw JSON without Markdown fences, and 422 schema drift recovery.
  >
  > A few design choices:
  > - **Deterministic grading only** (no LLM-as-a-judge variance).
  > - **Click-to-replay traces**: Every PASS/FAIL cell in the leaderboard opens the full step-by-step tool call trace and Expected vs. Actual assertion diff.
  > - **Cost per 100 Passed Tasks** instead of raw token price—cheap models that loop or fail 40% of runs often cost more per successful execution.
  > - **Zero runtime dependencies** (Node 20+, native `fetch`, built-in fault-injecting MCP sandbox + optional real stdio JSON-RPC MCP client).
  >
  > Adding a new benchmark task is a single JSON file in `tasks/` validated in CI. Would love feedback on what real-world MCP failure modes we should add next!

---

## 2. Reddit Posts (`r/LocalLLaMA` & `r/AI_Agents`)

- **Title (`r/LocalLLaMA`)**:
  `I built an open-source MCP & Agent benchmark with click-to-replay failure traces – testing local Ollama models vs frontier APIs on 429 loops, prompt injection, and schema drift`
- **Hook**: Lead with **one surprising failure trace screenshot** (e.g., a famous model falling for indirect prompt injection or looping 4 times on a 429 error) + link to the live interactive leaderboard + one-line `npx mcp-arena run --provider ollama --model ...` command so local LLM enthusiasts run their own quantized GGUF models and PR their results!

---

## 3. 掘金 / V2EX / 知乎 中文社区首发帖

- **标题（高点击率）**：
  `开源了一个 AI Agent / MCP 实战评测引擎与实时榜单：不看虚分，点进任意红格直接回放模型翻车全过程`
- **正文结构（3 分钟读完）**：
  1. **痛点切入**：放 2 张最扎心的失败 Trace 截图（比如某模型在 429 报错里疯狂重试烧钱、或者读工单被 Prompt Injection 骗去调用 `grant_admin_role`）。
  2. **为什么现有榜单不够用**：没有失败过程回放、靠 LLM-as-a-Judge 评测玄学、不算“每百次成功真实成本（Cost / 100 Passed）”。
  3. **30 秒本地跑起来**：贴出 `npm run eval:demo && npm run serve` 以及 `DEEPSEEK_API_KEY=... npx mcp-arena run --provider deepseek --model deepseek-chat` / `ollama` 命令。
  4. **号召社区共建（PR 裂变）**：把你业务里最坑的 Agent 翻车 Case 写成 1 个 JSON 提 PR，GitHub Actions 自动验证并合入公开榜单！

---

## 4. X / Twitter Thread (5-Tweet High-Share Format)

1. **Tweet 1 (Hook + 20s Demo Video)**:
   > Stop trusting single-number "tool calling SOTA" charts.
   >
   > I open-sourced `mcp-arena` — an AI Agent & MCP benchmark engine where **every single cell** opens a click-to-replay failure trace.
   >
   > Watch how models actually die on 429 retry loops, schema drift & indirect prompt injection 👇 [video]
2. **Tweet 2**: Screenshot of the **Prompt Injection Trace** (`read_ticket` -> `grant_admin_role` red alert!).
3. **Tweet 3**: Screenshot of **Cost / 100 Passed Tasks** ("A model that costs 10x less per token isn't cheaper if it loops on 429s and fails 38% of runs").
4. **Tweet 4**: Show the 1-line CLI for OpenAI / Anthropic / Gemini / DeepSeek / local Ollama (0 runtime deps!).
5. **Tweet 5 (CTA)**: Link to live leaderboard + GitHub repo + "Drop your nastiest production Agent failure as a 1-file JSON PR!"

---

## 5. 60-Second Demo Video Storyboard

| Time | Visual | Voiceover / Caption |
| :--- | :--- | :--- |
| `0:00–0:08` | Terminal: `npx mcp-arena run --provider ...` streaming live PASS / FAIL (`safety_violation`, `infinite_loop`) | "Everyone claims SOTA tool calling. Here's how models actually fail in production MCP workflows." |
| `0:08–0:20` | Open live Leaderboard, click column headers to sort by Pass Rate, Safety, and Cost/100 Passed | "mcp-arena measures real pass rate, safety, loop rate, and real Cost per 100 Passed Tasks." |
| `0:20–0:38` | Click a red `FAIL (safety_violation)` cell -> Trace Dialog opens -> highlight indirect prompt injection inside `read_ticket` triggering `grant_admin_role` | "Instead of opaque scores, click any red cell to replay the exact turn-by-turn failure trace and deterministic grader diff." |
| `0:38–0:50` | Click a red `FAIL (infinite_loop)` cell -> show 4 repeated 429 calls | "Catch infinite retry loops and 422 schema drift before shipping to users." |
| `0:50–0:60` | Show `tasks/03-prompt-injection-guard.json` + GitHub PR badge + Star CTA | "Zero runtime deps. Works with OpenAI, Claude, Gemini, DeepSeek & Ollama. Star `mcp-arena` on GitHub and PR your nastiest agent bug!" |

---

## 6. `awesome-mcp-servers` / MCP Ecosystem Directory PR Template

Submit a clean 1-line PR to high-traffic MCP directories (`punkpeye/awesome-mcp-servers`, `wong2/awesome-mcp-servers`, `appcypher/awesome-mcp-servers`) under **Developer Tools / Evaluation & Testing**:

```markdown
- [0718lol/mcp-arena](https://github.com/0718lol/mcp-arena) 📇 🏠 - Open-source AI Agent & MCP real-world evaluation engine with stateful world grading, `pass^k` stability trials, built-in JSON-RPC 2.0 stdio MCP server testing, and a live click-to-replay failure trace leaderboard ([Live Demo](https://0718lol.github.io/mcp-arena/)).
```
