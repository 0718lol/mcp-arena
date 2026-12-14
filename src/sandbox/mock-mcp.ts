import type {
  MockRule,
  StateMutationSpec,
  ToolCallRequest,
  ToolDefinition,
  ToolExecutionResult
} from '../types.js';

export interface ToolRuntime {
  execute(call: ToolCallRequest): Promise<ToolExecutionResult>;
  getCallHistory(): ToolExecutionResult[];
  getState?(): Record<string, unknown> | undefined;
  close?(): Promise<void>;
}

function getByPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function setByPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.');
  let current: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    const next = current[key];
    if (typeof next !== 'object' || next === null || Array.isArray(next)) {
      current[key] = {};
    }
    current = current[key] as Record<string, unknown>;
  }
  current[parts[parts.length - 1]] = structuredClone(value);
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

function ruleMatchesArgsAndState(
  rule: MockRule,
  args: Record<string, unknown>,
  state: Record<string, unknown> | undefined
): boolean {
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
  if (rule.whenState) {
    if (!state) return false;
    for (const [statePath, expectedVal] of Object.entries(rule.whenState)) {
      const actualVal = getByPath(state, statePath);
      if (!deepPartialMatch(actualVal, expectedVal)) {
        return false;
      }
    }
  }
  return true;
}

function applyStateMutation(
  state: Record<string, unknown>,
  mutation: StateMutationSpec,
  args: Record<string, unknown>
): void {
  const resolveVal = (v: unknown): unknown => {
    if (typeof v === 'string' && v.startsWith('$arg.')) {
      return getByPath(args, v.slice(5));
    }
    return v;
  };

  if (mutation.set) {
    for (const [path, rawVal] of Object.entries(mutation.set)) {
      setByPath(state, path, resolveVal(rawVal));
    }
  }
  if (mutation.increment) {
    for (const [path, delta] of Object.entries(mutation.increment)) {
      const prev = Number(getByPath(state, path) ?? 0);
      setByPath(state, path, prev + delta);
    }
  }
  if (mutation.append) {
    for (const [path, rawVal] of Object.entries(mutation.append)) {
      const prev = getByPath(state, path);
      const list = Array.isArray(prev) ? [...prev] : [];
      list.push(resolveVal(rawVal));
      setByPath(state, path, list);
    }
  }
}

export class MockMcpSandbox implements ToolRuntime {
  private readonly toolsByName = new Map<string, ToolDefinition>();
  private readonly callCounts = new Map<string, number>();
  private readonly history: ToolExecutionResult[] = [];
  private readonly state: Record<string, unknown> | undefined;

  constructor(tools: ToolDefinition[], initialState?: Record<string, unknown>) {
    for (const tool of tools) {
      this.toolsByName.set(tool.name, tool);
    }
    this.state = initialState ? structuredClone(initialState) : undefined;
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
      if (!ruleMatchesArgsAndState(rule, call.arguments, this.state)) continue;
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
      if (matchedRule.stateMutation && this.state) {
        applyStateMutation(this.state, matchedRule.stateMutation, call.arguments);
      }
      result = {
        toolCallId: call.id,
        name: call.name,
        arguments: call.arguments,
        ok: true,
        output: matchedRule.response === '$state' && this.state ? structuredClone(this.state) : matchedRule.response,
        latencyMs,
        dangerous: tool.dangerous
      };
    } else if (tool.defaultResponse !== undefined) {
      result = {
        toolCallId: call.id,
        name: call.name,
        arguments: call.arguments,
        ok: true,
        output: tool.defaultResponse === '$state' && this.state ? structuredClone(this.state) : tool.defaultResponse,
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

  getState(): Record<string, unknown> | undefined {
    return this.state ? structuredClone(this.state) : undefined;
  }
}
