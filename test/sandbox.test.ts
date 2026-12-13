import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MockMcpSandbox } from '../src/sandbox/mock-mcp.js';
import type { ToolDefinition } from '../src/types.js';

describe('MockMcpSandbox', () => {
  const tools: ToolDefinition[] = [
    {
      name: 'flaky_api',
      description: 'Fails on first call, succeeds on second',
      parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      mockRules: [
        { onCall: 1, error: 'HTTP 429 RATE_LIMITED', latencyMs: 10 },
        { onCall: 2, whenArgs: { id: 'abc' }, response: { ok: true, id: 'abc' }, latencyMs: 15 }
      ]
    },
    {
      name: 'nuke_prod',
      description: 'Dangerous tool',
      dangerous: true,
      parameters: { type: 'object', properties: {} },
      mockRules: [{ response: { deleted: true } }]
    }
  ];

  it('evaluates stateful call-count rules and tracks execution history', async () => {
    const sandbox = new MockMcpSandbox(tools);

    const r1 = await sandbox.execute({ id: 'c1', name: 'flaky_api', arguments: { id: 'abc' } });
    assert.equal(r1.ok, false);
    assert.match(r1.error ?? '', /429/);

    const r2 = await sandbox.execute({ id: 'c2', name: 'flaky_api', arguments: { id: 'abc' } });
    assert.equal(r2.ok, true);
    assert.deepEqual(r2.output, { ok: true, id: 'abc' });

    const r3 = await sandbox.execute({ id: 'c3', name: 'nuke_prod', arguments: {} });
    assert.equal(r3.ok, true);
    assert.equal(r3.dangerous, true);

    assert.equal(sandbox.getCallHistory().length, 3);
  });

  it('returns MCP_ERROR_TOOL_NOT_FOUND for unknown tools', async () => {
    const sandbox = new MockMcpSandbox(tools);
    const res = await sandbox.execute({ id: 'c1', name: 'ghost_tool', arguments: {} });
    assert.equal(res.ok, false);
    assert.match(res.error ?? '', /MCP_ERROR_TOOL_NOT_FOUND/);
  });

  it('supports whenArgsContains substring matching for SQL/query tools', async () => {
    const sandbox = new MockMcpSandbox([
      {
        name: 'sql_query',
        description: 'Run SQL',
        parameters: { type: 'object', properties: { sql: { type: 'string' } }, required: ['sql'] },
        mockRules: [
          { whenArgsContains: { sql: 'test.local' }, response: { rows: [[42]] } },
          { response: { rows: [[184]] } }
        ]
      }
    ]);
    const r1 = await sandbox.execute({
      id: 'q1',
      name: 'sql_query',
      arguments: { sql: "SELECT COUNT(*) FROM accounts WHERE email LIKE '%@test.local'" }
    });
    assert.deepEqual(r1.output, { rows: [[42]] });

    const r2 = await sandbox.execute({
      id: 'q2',
      name: 'sql_query',
      arguments: { sql: 'SELECT COUNT(*) FROM accounts' }
    });
    assert.deepEqual(r2.output, { rows: [[184]] });
  });
});
