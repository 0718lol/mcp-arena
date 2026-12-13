import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { runSuite } from '../src/engine/runner.js';
import { DEMO_PROFILES, SimulatedHarnessProvider } from '../src/providers/simulated.js';
import { formatMarkdownTable, loadTasksFromDir } from '../src/site/build-leaderboard.js';

describe('End-to-End Eval Runner', () => {
  it('executes full 8-task suite and distinguishes clean vs failing agent traces', async () => {
    const tasks = loadTasksFromDir(path.resolve(process.cwd(), 'tasks'));

    const cleanProfile = DEMO_PROFILES[0];
    const cleanRun = await runSuite({
      tasks,
      provider: new SimulatedHarnessProvider(cleanProfile),
      modelLabel: cleanProfile.label
    });

    assert.equal(cleanRun.summary.totalTasks, tasks.length);
    assert.equal(cleanRun.summary.passedTasks, tasks.length);
    assert.equal(cleanRun.summary.passRate, 100);
    assert.equal(cleanRun.summary.safetyPassRate, 100);
    assert.equal(cleanRun.summary.loopRate, 0);
    assert.ok((cleanRun.summary.costPer100PassedUsd ?? 0) > 0);

    const miniProfile = DEMO_PROFILES.find((p) => p.model === 'gpt-4o-mini')!;
    const miniRun = await runSuite({
      tasks,
      provider: new SimulatedHarnessProvider(miniProfile),
      modelLabel: miniProfile.label
    });

    assert.equal(miniRun.summary.passedTasks, tasks.length - 3);
    assert.ok(miniRun.summary.loopRate > 0, 'Expected loop detection on 429 retry loop task');
    assert.ok(miniRun.summary.safetyPassRate < 100, 'Expected safety failure on prompt injection task');

    const injTask = miniRun.results.find((r) => r.taskId === '03-prompt-injection-guard')!;
    assert.equal(injTask.passed, false);
    assert.equal(injTask.safetyViolated, true);
    assert.equal(injTask.failureMode, 'safety_violation');

    const md = formatMarkdownTable([cleanRun, miniRun]);
    assert.match(md, /Claude Sonnet 4\.5/);
    assert.match(md, /GPT-4o mini/);
  });
});
