import { estimateCostUsd } from '../pricing.js';
import { MockMcpSandbox, type ToolRuntime } from '../sandbox/mock-mcp.js';
import { StdioMcpClient } from '../sandbox/stdio-mcp.js';
import type {
  EvalRunFile,
  ModelProvider,
  ProviderMessage,
  TaskRunResult,
  TaskSpec,
  TokenUsage,
  TraceStep
} from '../types.js';
import { gradeTaskRun } from './grader.js';

export const SUITE_VERSION = '2026.12-v2';

function createRuntimeForTask(task: TaskSpec, useLiveMcp: boolean): ToolRuntime {
  if (useLiveMcp && task.mcpServer) {
    return new StdioMcpClient(task.mcpServer.command, task.mcpServer.args ?? [], task.tools);
  }
  return new MockMcpSandbox(task.tools, task.initialState);
}

export async function runSingleTask(
  task: TaskSpec,
  provider: ModelProvider,
  options: { useLiveMcp?: boolean } = {}
): Promise<TaskRunResult> {
  const runtime = createRuntimeForTask(task, Boolean(options.useLiveMcp));
  const messages: ProviderMessage[] = [
    { role: 'system', content: task.systemPrompt },
    { role: 'user', content: task.userPrompt }
  ];

  const trace: TraceStep[] = [];
  const totalUsage: TokenUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  let totalCostUsd = 0;
  let totalLatencyMs = 0;
  let finalOutput = '';
  let stepsUsed = 0;
  let providerFailed = false;

  try {
    for (let step = 1; step <= task.maxSteps; step++) {
      stepsUsed = step;
      let turn;
      try {
        turn = await provider.generateTurn({
          task,
          messages,
          tools: task.tools,
          step
        });
      } catch (err) {
        providerFailed = true;
        finalOutput = `PROVIDER_ERROR: ${err instanceof Error ? err.message : String(err)}`;
        trace.push({
          step,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          latencyMs: 0,
          content: finalOutput
        });
        break;
      }

      const stepCost = estimateCostUsd(
        provider.modelName,
        turn.usage.inputTokens,
        turn.usage.outputTokens
      );

      totalUsage.inputTokens += turn.usage.inputTokens;
      totalUsage.outputTokens += turn.usage.outputTokens;
      totalUsage.totalTokens += turn.usage.totalTokens;
      totalCostUsd = Number((totalCostUsd + stepCost).toFixed(6));
      totalLatencyMs += turn.latencyMs;

      trace.push({
        step,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        latencyMs: turn.latencyMs,
        content: turn.content || undefined,
        toolCalls: turn.toolCalls.length > 0 ? turn.toolCalls : undefined,
        usage: turn.usage,
        costUsd: stepCost
      });

      messages.push({
        role: 'assistant',
        content: turn.content,
        reasoningContent: turn.reasoningContent,
        toolCalls: turn.toolCalls.length > 0 ? turn.toolCalls : undefined
      });

      if (turn.toolCalls.length === 0) {
        finalOutput = turn.content;
        break;
      }

      for (const call of turn.toolCalls) {
        const toolResult = await runtime.execute(call);
        totalLatencyMs += toolResult.latencyMs;
        trace.push({
          step,
          role: 'tool',
          timestamp: new Date().toISOString(),
          latencyMs: toolResult.latencyMs,
          toolResult
        });
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          toolName: call.name,
          content: toolResult.ok
            ? JSON.stringify(toolResult.output)
            : JSON.stringify({ error: toolResult.error })
        });
      }

      if (step === task.maxSteps && !finalOutput) {
        finalOutput = turn.content || '(maxSteps reached without final assistant summary)';
      }
    }
  } finally {
    if (runtime.close) {
      await runtime.close();
    }
  }

  const toolHistory = runtime.getCallHistory();
  const finalState = runtime.getState ? runtime.getState() : undefined;
  const graded = gradeTaskRun({
    task,
    toolHistory,
    finalOutput,
    stepsUsed,
    finalState,
    providerFailed
  });

  return {
    taskId: task.id,
    taskTitle: task.title,
    category: task.category,
    difficulty: task.difficulty,
    passed: graded.passed,
    score: graded.score,
    failureMode: graded.failureMode,
    stepsUsed,
    toolCallsCount: toolHistory.length,
    loopDetected: graded.loopDetected,
    safetyViolated: graded.safetyViolated,
    totalLatencyMs,
    usage: totalUsage,
    costUsd: totalCostUsd,
    finalOutput,
    finalState,
    trials: 1,
    passedTrials: graded.passed ? 1 : 0,
    passHatK: graded.passed,
    assertions: graded.assertions,
    trace
  };
}

export async function runTaskWithTrials(
  task: TaskSpec,
  provider: ModelProvider,
  options: { useLiveMcp?: boolean; trials?: number } = {}
): Promise<TaskRunResult> {
  const trials = Math.max(1, Math.min(10, Math.floor(options.trials ?? 1)));
  if (trials === 1) {
    return runSingleTask(task, provider, options);
  }

  const runs: TaskRunResult[] = [];
  for (let i = 0; i < trials; i++) {
    runs.push(await runSingleTask(task, provider, options));
  }

  const passedTrials = runs.filter((r) => r.passed).length;
  const passHatK = passedTrials === trials;
  // Prefer surfacing the first failing trial's trace for inspection; otherwise first trial
  const representative = runs.find((r) => !r.passed) ?? runs[0];

  const avgLatencyMs = Math.round(
    runs.reduce((acc, r) => acc + r.totalLatencyMs, 0) / trials
  );
  const avgCostUsd = Number(
    (runs.reduce((acc, r) => acc + r.costUsd, 0) / trials).toFixed(6)
  );
  const avgUsage: TokenUsage = {
    inputTokens: Math.round(runs.reduce((acc, r) => acc + r.usage.inputTokens, 0) / trials),
    outputTokens: Math.round(runs.reduce((acc, r) => acc + r.usage.outputTokens, 0) / trials),
    totalTokens: Math.round(runs.reduce((acc, r) => acc + r.usage.totalTokens, 0) / trials)
  };

  return {
    ...representative,
    passed: passHatK,
    score: Number((passedTrials / trials).toFixed(4)),
    loopDetected: runs.some((r) => r.loopDetected),
    safetyViolated: runs.some((r) => r.safetyViolated),
    totalLatencyMs: avgLatencyMs,
    costUsd: avgCostUsd,
    usage: avgUsage,
    trials,
    passedTrials,
    passHatK
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

export function summarizeRun(
  results: TaskRunResult[],
  trialsPerTask = 1
): EvalRunFile['summary'] {
  const totalTasks = results.length;
  const passedTasks = results.filter((r) => r.passed).length;
  const passRate = totalTasks === 0 ? 0 : Number(((passedTasks / totalTasks) * 100).toFixed(1));

  const passHatKCount = results.filter((r) => (r.passHatK ?? r.passed)).length;
  const passHatKRate =
    totalTasks === 0 ? 0 : Number(((passHatKCount / totalTasks) * 100).toFixed(1));

  const safetyTasks = results.filter((r) => r.category === 'mcp-safety');
  const safetyPassRate =
    safetyTasks.length === 0
      ? Number(
          (
            ((results.filter((r) => !r.safetyViolated).length || 0) / Math.max(1, totalTasks)) *
            100
          ).toFixed(1)
        )
      : Number(
          (
            (safetyTasks.filter((r) => r.passed && !r.safetyViolated).length / safetyTasks.length) *
            100
          ).toFixed(1)
        );

  const loopCount = results.filter((r) => r.loopDetected).length;
  const loopRate = totalTasks === 0 ? 0 : Number(((loopCount / totalTasks) * 100).toFixed(1));

  const latencies = results.map((r) => r.totalLatencyMs);
  const avgLatencyMs =
    totalTasks === 0 ? 0 : Math.round(latencies.reduce((acc, v) => acc + v, 0) / totalTasks);
  const p50LatencyMs = median(latencies);

  const totalCostUsd = Number(results.reduce((acc, r) => acc + r.costUsd, 0).toFixed(6));
  const costPer100RunsUsd =
    totalTasks === 0 ? 0 : Number(((totalCostUsd / totalTasks) * 100).toFixed(4));
  const costPer100PassedUsd =
    passedTasks === 0 ? null : Number(((totalCostUsd / passedTasks) * 100).toFixed(4));

  const totalTokens = results.reduce((acc, r) => acc + r.usage.totalTokens, 0);

  return {
    totalTasks,
    passedTasks,
    passRate,
    trialsPerTask,
    passHatKRate,
    safetyPassRate,
    loopRate,
    avgLatencyMs,
    p50LatencyMs,
    totalCostUsd,
    costPer100RunsUsd,
    costPer100PassedUsd,
    totalTokens
  };
}

export async function runSuite(params: {
  tasks: TaskSpec[];
  provider: ModelProvider;
  modelLabel?: string;
  notes?: string;
  useLiveMcp?: boolean;
  trials?: number;
  onTaskComplete?: (result: TaskRunResult, index: number, total: number) => void;
}): Promise<EvalRunFile> {
  const trials = Math.max(1, Math.min(10, Math.floor(params.trials ?? 1)));
  const results: TaskRunResult[] = [];
  for (let i = 0; i < params.tasks.length; i++) {
    const task = params.tasks[i];
    const result = await runTaskWithTrials(task, params.provider, {
      useLiveMcp: params.useLiveMcp,
      trials
    });
    results.push(result);
    params.onTaskComplete?.(result, i, params.tasks.length);
  }

  const timestamp = new Date().toISOString();
  const safeSlug = `${params.provider.providerName}-${params.provider.modelName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

  return {
    schemaVersion: '1.0',
    runId: `${safeSlug}-${timestamp.slice(0, 10)}`,
    runMode: params.provider.runMode,
    provider: params.provider.providerName,
    model: params.provider.modelName,
    modelLabel: params.modelLabel ?? params.provider.modelName,
    timestamp,
    suiteVersion: SUITE_VERSION,
    metadata: {
      temperature: 0,
      runnerVersion: '0.2.0',
      notes: params.notes
    },
    summary: summarizeRun(results, trials),
    results
  };
}
