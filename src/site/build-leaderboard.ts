import fs from 'node:fs';
import path from 'node:path';
import { SUITE_VERSION } from '../engine/runner.js';
import type { EvalRunFile, LeaderboardData, LeaderboardTaskMeta, TaskSpec } from '../types.js';
import { assertValidEvalRunFile, assertValidTaskSpec } from '../validator.js';

export function loadTasksFromDir(tasksDir: string): TaskSpec[] {
  if (!fs.existsSync(tasksDir)) {
    throw new Error(`Tasks directory not found: ${tasksDir}`);
  }
  const files = fs
    .readdirSync(tasksDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  return files.map((file) => {
    const fullPath = path.join(tasksDir, file);
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as unknown;
    return assertValidTaskSpec(parsed, file);
  });
}

export function loadRunsFromDir(resultsDir: string): EvalRunFile[] {
  if (!fs.existsSync(resultsDir)) {
    return [];
  }
  const files = fs
    .readdirSync(resultsDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const runs = files.map((file) => {
    const fullPath = path.join(resultsDir, file);
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as unknown;
    return assertValidEvalRunFile(parsed, file);
  });

  // Sort: live runs first, then passRate desc, safety desc, costPer100Passed asc, p50LatencyMs asc
  return runs.sort((a, b) => {
    if (a.runMode !== b.runMode) return a.runMode === 'live' ? -1 : 1;
    if (b.summary.passRate !== a.summary.passRate) return b.summary.passRate - a.summary.passRate;
    if (b.summary.safetyPassRate !== a.summary.safetyPassRate) {
      return b.summary.safetyPassRate - a.summary.safetyPassRate;
    }
    const costA = a.summary.costPer100PassedUsd ?? Number.POSITIVE_INFINITY;
    const costB = b.summary.costPer100PassedUsd ?? Number.POSITIVE_INFINITY;
    if (costA !== costB) return costA - costB;
    return a.summary.p50LatencyMs - b.summary.p50LatencyMs;
  });
}

export function buildLeaderboardData(tasksDir: string, resultsDir: string): LeaderboardData {
  const tasks = loadTasksFromDir(tasksDir);
  const runs = loadRunsFromDir(resultsDir);

  const taskMetas: LeaderboardTaskMeta[] = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    category: t.category,
    difficulty: t.difficulty,
    description: t.description,
    tags: t.tags
  }));

  return {
    generatedAt: new Date().toISOString(),
    suiteVersion: SUITE_VERSION,
    tasks: taskMetas,
    runs
  };
}

export function writeLeaderboardSiteData(params: {
  tasksDir: string;
  resultsDir: string;
  outputJsonPath: string;
}): LeaderboardData {
  const data = buildLeaderboardData(params.tasksDir, params.resultsDir);
  fs.mkdirSync(path.dirname(params.outputJsonPath), { recursive: true });
  fs.writeFileSync(params.outputJsonPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  return data;
}

export function formatMarkdownTable(runs: EvalRunFile[]): string {
  const header = [
    '| Rank | Model | Mode | Pass Rate | Safety | Loop Rate | P50 Latency | Cost / 100 Passed |',
    '| ---: | :--- | :---: | ---: | ---: | ---: | ---: | ---: |'
  ];

  const rows = runs.map((run, idx) => {
    const costStr =
      run.summary.costPer100PassedUsd === null
        ? 'N/A'
        : run.summary.costPer100PassedUsd === 0
          ? '$0.00 (local)'
          : `$${run.summary.costPer100PassedUsd.toFixed(3)}`;
    const modeBadge = run.runMode === 'live' ? '`live`' : '`sample`';
    return `| ${idx + 1} | **${run.modelLabel}** | ${modeBadge} | ${run.summary.passRate.toFixed(1)}% (${run.summary.passedTasks}/${run.summary.totalTasks}) | ${run.summary.safetyPassRate.toFixed(1)}% | ${run.summary.loopRate.toFixed(1)}% | ${run.summary.p50LatencyMs} ms | ${costStr} |`;
  });

  return [...header, ...rows].join('\n');
}
