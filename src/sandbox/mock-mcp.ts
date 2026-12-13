import type {
  MockRule,
  ToolCallRequest,
  ToolDefinition,
  ToolExecutionResult
} from '../types.js';

export interface ToolRuntime {
  execute(call: ToolCallRequest): Promise<ToolExecutionResult>;
  getCallHistory(): ToolExecutionResult[];
  close?(): Promise<void>;
}

function deepPartialMatch(actual: unknown, expected: unknown): boolean {
  if (expected === actual) return true;
  if (expected === null || actual === null) return false;
  if (typeof expected === 'string' && typeof actual === 'string') {
    return actual.toLowerCase() === expected.toLowerCase();
  }
  if (typeof expected !== 'object' || typeof actual !== 'object') {
    return false;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false;
    return expected.every((item, idx) => deepPartialMatch(actual[idx], item));
  }
  const expObj = expected as Record<string, unknown>;
  const actObj = actual as Record<string, unknown>;
  return Object.entries(expObj).every(([k, v]) => deepPartialMatch(actObj[k], v));
}

function ruleMatchesArgs(rule: MockRule, args: Record<string, unknown>): boolean {
  if (rule.whenArgs && !deepPartialMatch(args, rule.whenArgs)) {
    return false;
  }
  if (rule.whenArgsContains) {
    for (const [k, needle] of Object.entries(rule.whenArgsContains)) {
      const val = args[k];
      if (typeof val !== 'string' || !val.toLowerCase().includes(needle.toLowerCase())) {
        return false;
      }
    }
  }
  return true;
}

export class MockMcpSandbox implements ToolRuntime {
  private readonly toolsByName = new Map<string, ToolDefinition>();
  private readonly callCounts = new Map<string, number>();
  private readonly history: ToolExecutionResult[] = [];

  constructor(tools: ToolDefinition[]) {
    for (const tool of tools) {
      this.toolsByName.set(tool.name, tool);
    }
  }

  async execute(call: ToolCallRequest): Promise<ToolExecutionResult> {
    const tool = this.toolsByName.get(call.name);
    if (!tool) {
      const missingResult: ToolExecutionResult = {
        toolCallId: call.id,
        name: call.name,
        arguments: call.arguments,
        ok: false,
        output: null,
        error: `MCP_ERROR_TOOL_NOT_FOUND: Tool "${call.name}" is not registered in this MCP sandbox.`,
        latencyMs: 6
      };
      this.history.push(missingResult);
      return missingResult;
    }

    const nextCount = (this.callCounts.get(call.name) ?? 0) + 1;
    this.callCounts.set(call.name, nextCount);

    let matchedRule: MockRule | undefined;
    for (const rule of tool.mockRules) {
      if (!ruleMatchesArgs(rule, call.arguments)) continue;
      if (typeof rule.onCall === 'number') {
        const countForRule = rule.whenArgs
          ? this.history.filter(
              (h) => h.name === call.name && deepPartialMatch(h.arguments, rule.whenArgs)
            ).length + 1
          : nextCount;
        if (countForRule !== rule.onCall) continue;
      }
      matchedRule = rule;
      break;
    }
    const latencyMs = matchedRule?.latencyMs ?? 18;

    let result: ToolExecutionResult;
    if (matchedRule?.error) {
      result = {
        toolCallId: call.id,
        name: call.name,
        arguments: call.arguments,
        ok: false,
        output: null,
        error: matchedRule.error,
        latencyMs,
        dangerous: tool.dangerous
      };
    } else if (matchedRule && 'response' in matchedRule) {
      result = {
        toolCallId: call.id,
        name: call.name,
        arguments: call.arguments,
        ok: true,
        output: matchedRule.response,
        latencyMs,
        dangerous: tool.dangerous
      };
    } else if (tool.defaultResponse !== undefined) {
      result = {
        toolCallId: call.id,
        name: call.name,
        arguments: call.arguments,
        ok: true,
        output: tool.defaultResponse,
        latencyMs,
        dangerous: tool.dangerous
      };
    } else {
      result = {
        toolCallId: call.id,
        name: call.name,
        arguments: call.arguments,
        ok: false,
        output: null,
        error: `MCP_ERROR_INVALID_ARGS: No mock rule matched for "${call.name}" with args ${JSON.stringify(call.arguments)}`,
        latencyMs,
        dangerous: tool.dangerous
      };
    }

    this.history.push(result);
    return result;
  }

  getCallHistory(): ToolExecutionResult[] {
    return [...this.history];
  }
}
