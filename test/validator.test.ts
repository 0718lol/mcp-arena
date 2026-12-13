import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { loadTasksFromDir } from '../src/site/build-leaderboard.js';
import { validateEvalRunFile, validateTaskSpec } from '../src/validator.js';

describe('Schema Validator', () => {
  it('validates all bundled benchmark tasks in tasks/', () => {
    const tasksDir = path.resolve(process.cwd(), 'tasks');
    const tasks = loadTasksFromDir(tasksDir);
    assert.ok(tasks.length >= 8, `Expected at least 8 bundled tasks, got ${tasks.length}`);

    const ids = new Set<string>();
    for (const task of tasks) {
      const check = validateTaskSpec(task);
      assert.equal(check.valid, true, `Task ${task.id} failed: ${JSON.stringify(check.issues)}`);
      assert.equal(ids.has(task.id), false, `Duplicate task id: ${task.id}`);
      ids.add(task.id);
    }
  });

  it('rejects invalid TaskSpec payloads with precise field paths', () => {
    const res = validateTaskSpec({
      id: 'INVALID ID WITH SPACES',
      title: 'ok',
      category: 'unknown-category',
      difficulty: 'impossible',
      description: 'short',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      maxSteps: 99,
      tags: [123],
      tools: [
        { name: 'dup_tool', description: 'tool one', parameters: { type: 'object' }, mockRules: [] },
        { name: 'dup_tool', description: 'tool two', parameters: { type: 'object' }, mockRules: [] }
      ],
      assertions: []
    });

    assert.equal(res.valid, false);
    const paths = new Set(res.issues.map((i) => i.path));
    assert.ok(paths.has('$.id'));
    assert.ok(paths.has('$.category'));
    assert.ok(paths.has('$.difficulty'));
    assert.ok(paths.has('$.maxSteps'));
    assert.ok(paths.has('$.tools[1].name'));
    assert.ok(paths.has('$.assertions'));
  });

  it('rejects malformed EvalRunFile payloads', () => {
    const res = validateEvalRunFile({
      schemaVersion: '2.0',
      runMode: 'unknown',
      results: []
    });
    assert.equal(res.valid, false);
    assert.ok(res.issues.some((i) => i.path === '$.schemaVersion'));
    assert.ok(res.issues.some((i) => i.path === '$.runMode'));
  });
});
