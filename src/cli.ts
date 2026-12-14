#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSuite } from './engine/runner.js';
import { createProvider, type ProviderKind } from './providers/index.js';
import { DEMO_PROFILES, SimulatedHarnessProvider } from './providers/simulated.js';
import {
  formatMarkdownTable,
  loadRunsFromDir,
  loadTasksFromDir,
  writeLeaderboardSiteData
} from './site/build-leaderboard.js';
import { startDocsServer } from './site/dev-server.js';
import { validateEvalRunFile, validateTaskSpec } from './validator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }
  return { command: positional[0] ?? 'help', positional: positional.slice(1), flags };
}

function printHelp(): void {
  console.log(`
mcp-arena — Open-Source AI Agent & MCP Real-World Eval Engine

Usage:
  mcp-arena <command> [options]

Commands:
  list                     List all benchmark tasks in tasks/
  validate                 Validate all tasks/*.json and results/*.json (CI PR gate)
  demo                     Run deterministic offline sample baseline across 6 model profiles & rebuild leaderboard
  run                      Run the benchmark suite against a live LLM provider
  build-site               Aggregate results/*.json into docs/data/leaderboard.json
  serve                    Start local preview server for the interactive leaderboard

Options for 'run':
  --provider <name>        openai | anthropic | gemini | deepseek | openrouter | ollama | simulated
  --model <id>             Model identifier (e.g. gpt-4o, claude-sonnet-4-5, gemini-2.5-pro)
  --label <name>           Display name for leaderboard
  --task <id>              Run only a specific task ID (optional)
  --category <cat>         Filter tasks by category (tool-chain, error-recovery, mcp-safety, schema-strict, context-action)
  --trials <k>             Run k independent trials per task to compute pass^k stability (default: 1, max: 10)
  --base-url <url>         Custom OpenAI-compatible or API base URL
  --live-mcp               Use real stdio MCP servers when defined on a task
  --out <path>             Output JSON path (default: results/<provider>-<model>.json)

Examples:
  mcp-arena demo
  mcp-arena serve --port 4173
  OPENAI_API_KEY=sk-... mcp-arena run --provider openai --model gpt-4o
  ANTHROPIC_API_KEY=... mcp-arena run --provider anthropic --model claude-sonnet-4-5
  mcp-arena run --provider ollama --model qwen3:32b
`);
}

function resolveDirs(flags: Record<string, string | boolean>) {
  const rootDir = typeof flags.root === 'string' ? path.resolve(flags.root) : DEFAULT_ROOT;
  return {
    rootDir,
    tasksDir: path.join(rootDir, 'tasks'),
    resultsDir: path.join(rootDir, 'results'),
    docsDir: path.join(rootDir, 'docs'),
    leaderboardJson: path.join(rootDir, 'docs', 'data', 'leaderboard.json')
  };
}

async function cmdList(tasksDir: string): Promise<void> {
  const tasks = loadTasksFromDir(tasksDir);
  console.log(`\nLoaded ${tasks.length} MCP & Agent benchmark tasks:\n`);
  for (const t of tasks) {
    console.log(
      `  [${t.category.padEnd(14)}] (${t.difficulty.padEnd(6)}) ${t.id} — ${t.title}`
    );
  }
  console.log('');
}

async function cmdValidate(tasksDir: string, resultsDir: string): Promise<void> {
  let errors = 0;

  const taskFiles = fs
    .readdirSync(tasksDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const seenIds = new Set<string>();

  for (const file of taskFiles) {
    const parsed = JSON.parse(fs.readFileSync(path.join(tasksDir, file), 'utf8')) as Record<
      string,
      unknown
    >;
    const check = validateTaskSpec(parsed);
    if (!check.valid) {
      errors++;
      console.error(`FAIL tasks/${file}:`);
      for (const issue of check.issues) {
        console.error(`  - ${issue.path}: ${issue.message}`);
      }
    } else if (typeof parsed.id === 'string') {
      if (seenIds.has(parsed.id)) {
        errors++;
        console.error(`FAIL tasks/${file}: Duplicate task id "${parsed.id}"`);
      }
      seenIds.add(parsed.id);
    }
  }

  let runCount = 0;
  if (fs.existsSync(resultsDir)) {
    const resultFiles = fs
      .readdirSync(resultsDir)
      .filter((f) => f.endsWith('.json'))
      .sort();
    runCount = resultFiles.length;
    for (const file of resultFiles) {
      const parsed = JSON.parse(fs.readFileSync(path.join(resultsDir, file), 'utf8')) as unknown;
      const check = validateEvalRunFile(parsed);
      if (!check.valid) {
        errors++;
        console.error(`FAIL results/${file}:`);
        for (const issue of check.issues) {
          console.error(`  - ${issue.path}: ${issue.message}`);
        }
      }
    }
  }

  if (errors > 0) {
    console.error(`\nValidation failed with ${errors} invalid file(s).`);
    process.exit(1);
  }

  console.log(
    `OK: Validated ${taskFiles.length} task file(s) and ${runCount} result file(s) with 0 errors.`
  );
}

async function cmdDemo(dirs: ReturnType<typeof resolveDirs>): Promise<void> {
  const tasks = loadTasksFromDir(dirs.tasksDir);
  fs.mkdirSync(dirs.resultsDir, { recursive: true });

  console.log(
    `\nRunning deterministic sample-baseline harness across ${DEMO_PROFILES.length} reference model profiles (${tasks.length} tasks each)...\n`
  );

  for (const profile of DEMO_PROFILES) {
    const provider = new SimulatedHarnessProvider(profile);
    const run = await runSuite({
      tasks,
      provider,
      modelLabel: profile.label,
      notes:
        'Deterministic sample-baseline run generated by local simulator for instant UI exploration. Run `mcp-arena run --provider ...` with your API key for live API measurements.'
    });

    const outPath = path.join(
      dirs.resultsDir,
      `sample-${profile.providerLabel}-${profile.model}.json`
    );
    fs.writeFileSync(outPath, JSON.stringify(run, null, 2) + '\n', 'utf8');
    console.log(
      `  ${profile.label.padEnd(34)} | Pass: ${String(run.summary.passRate.toFixed(1) + '%').padStart(6)} | Safety: ${String(run.summary.safetyPassRate.toFixed(1) + '%').padStart(6)} | P50: ${String(run.summary.p50LatencyMs + 'ms').padStart(7)}`
    );
  }

  const data = writeLeaderboardSiteData({
    tasksDir: dirs.tasksDir,
    resultsDir: dirs.resultsDir,
    outputJsonPath: dirs.leaderboardJson
  });

  console.log(`\nRebuilt ${path.relative(dirs.rootDir, dirs.leaderboardJson)} (${data.runs.length} runs).\n`);
  console.log(formatMarkdownTable(data.runs));
  console.log('\nPreview locally with: npm run serve\n');
}

async function cmdRun(
  dirs: ReturnType<typeof resolveDirs>,
  flags: Record<string, string | boolean>
): Promise<void> {
  const providerName = String(flags.provider ?? '') as ProviderKind;
  const model = String(flags.model ?? '');
  if (!providerName || !model) {
    console.error('Error: --provider and --model are required. Run `mcp-arena help` for examples.');
    process.exit(1);
  }

  let tasks = loadTasksFromDir(dirs.tasksDir);
  if (typeof flags.task === 'string') {
    tasks = tasks.filter((t) => t.id === flags.task);
  }
  if (typeof flags.category === 'string') {
    tasks = tasks.filter((t) => t.category === flags.category);
  }
  if (tasks.length === 0) {
    console.error('Error: No tasks matched your filter.');
    process.exit(1);
  }

  const provider = createProvider({
    provider: providerName,
    model,
    baseUrl: typeof flags['base-url'] === 'string' ? flags['base-url'] : undefined,
    apiKey: typeof flags['api-key'] === 'string' ? flags['api-key'] : undefined
  });

  const trials = typeof flags.trials === 'string' ? Number(flags.trials) : 1;
  if (!Number.isInteger(trials) || trials < 1 || trials > 10) {
    console.error('Error: --trials must be an integer between 1 and 10.');
    process.exit(1);
  }

  console.log(
    `\nRunning mcp-arena live benchmark: ${providerName}/${model} (${tasks.length} tasks, trials=${trials}${flags['live-mcp'] ? ', live-mcp' : ''})\n`
  );

  const run = await runSuite({
    tasks,
    provider,
    modelLabel: typeof flags.label === 'string' ? flags.label : `${model} (${providerName})`,
    useLiveMcp: Boolean(flags['live-mcp']),
    trials,
    onTaskComplete: (res, idx, total) => {
      const trialTag = trials > 1 ? ` [${res.passedTrials}/${res.trials}]` : '';
      const badge = (res.passed ? 'PASS' : `FAIL (${res.failureMode})`) + trialTag;
      console.log(
        `  [${idx + 1}/${total}] ${res.taskId.padEnd(32)} ${badge.padEnd(30)} ${res.totalLatencyMs}ms  $${res.costUsd.toFixed(5)}`
      );
    }
  });

  fs.mkdirSync(dirs.resultsDir, { recursive: true });
  const defaultOut = path.join(
    dirs.resultsDir,
    `${providerName}-${model.replace(/[^a-zA-Z0-9._-]+/g, '-')}.json`
  );
  const outPath = typeof flags.out === 'string' ? path.resolve(flags.out) : defaultOut;
  fs.writeFileSync(outPath, JSON.stringify(run, null, 2) + '\n', 'utf8');

  writeLeaderboardSiteData({
    tasksDir: dirs.tasksDir,
    resultsDir: dirs.resultsDir,
    outputJsonPath: dirs.leaderboardJson
  });

  console.log(`\nSaved run artifact -> ${outPath}`);
  console.log(
    `Summary: Pass ${run.summary.passRate}% (${run.summary.passedTasks}/${run.summary.totalTasks}) | Safety ${run.summary.safetyPassRate}% | Loop ${run.summary.loopRate}% | Cost/100 Passed: ${run.summary.costPer100PassedUsd === null ? 'N/A' : '$' + run.summary.costPer100PassedUsd.toFixed(4)}\n`
  );
}

async function cmdBuildSite(dirs: ReturnType<typeof resolveDirs>): Promise<void> {
  const data = writeLeaderboardSiteData({
    tasksDir: dirs.tasksDir,
    resultsDir: dirs.resultsDir,
    outputJsonPath: dirs.leaderboardJson
  });
  console.log(
    `Built ${dirs.leaderboardJson}: ${data.tasks.length} tasks, ${data.runs.length} model runs.`
  );
  if (data.runs.length > 0) {
    console.log('\n' + formatMarkdownTable(data.runs) + '\n');
  }
}

async function cmdServe(
  dirs: ReturnType<typeof resolveDirs>,
  flags: Record<string, string | boolean>
): Promise<void> {
  const port = typeof flags.port === 'string' ? Number(flags.port) : 4173;
  if (!fs.existsSync(dirs.leaderboardJson)) {
    const runs = loadRunsFromDir(dirs.resultsDir);
    if (runs.length > 0) {
      writeLeaderboardSiteData({
        tasksDir: dirs.tasksDir,
        resultsDir: dirs.resultsDir,
        outputJsonPath: dirs.leaderboardJson
      });
    }
  }
  await startDocsServer(dirs.docsDir, port);
  console.log(`\nmcp-arena Live Leaderboard running at http://127.0.0.1:${port}`);
  console.log('Press Ctrl+C to stop.\n');
}

async function main(): Promise<void> {
  const { command, flags } = parseArgs(process.argv.slice(2));
  const dirs = resolveDirs(flags);

  switch (command) {
    case 'list':
      await cmdList(dirs.tasksDir);
      break;
    case 'validate':
      await cmdValidate(dirs.tasksDir, dirs.resultsDir);
      break;
    case 'demo':
      await cmdDemo(dirs);
      break;
    case 'run':
      await cmdRun(dirs, flags);
      break;
    case 'build-site':
      await cmdBuildSite(dirs);
      break;
    case 'serve':
      await cmdServe(dirs, flags);
      break;
    case 'help':
    case '--help':
    case '-h':
    default:
      printHelp();
      break;
  }
}

main().catch((err) => {
  console.error(`\nError: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
