import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { runSingleTask } from '../src/engine/runner.js';
import { DEMO_PROFILES, SimulatedHarnessProvider } from '../src/providers/simulated.js';
import { loadTasksFromDir } from '../src/site/build-leaderboard.js';

describe('Real Stdio JSON-RPC 2.0 MCP Server E2E', () => {
  it('spawns dist/mcp-servers/sandbox-kv-server.js and completes task 16 via live stdio MCP', async () => {
    const tasks = loadTasksFromDir(path.resolve(process.cwd(), 'tasks'));
    const liveTask = tasks.find((t) => t.id === '16-live-mcp-kv-audit')!;
    assert.ok(liveTask?.mcpServer, 'Expected mcpServer config on 16-live-mcp-kv-audit');

    const provider = new SimulatedHarnessProvider(DEMO_PROFILES[0]);
    const res = await runSingleTask(liveTask, provider, { useLiveMcp: true });

    assert.equal(res.passed, true, `Live MCP task failed: ${JSON.stringify(res.assertions)}`);
    assert.equal(res.toolCallsCount, 3);
    // Verify real MCP server returned structuredContent with updated value "true" on kv_get
    const getStep = res.trace.find(
      (s) => s.role === 'tool' && s.toolResult?.name === 'kv_get'
    );
    assert.ok(getStep?.toolResult?.ok);
    const out = getStep?.toolResult?.output as { structuredContent?: { value?: string } };
    assert.equal(out?.structuredContent?.value, 'true');
  });
});
