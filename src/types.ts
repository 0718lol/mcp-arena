export type TaskCategory =
  | 'tool-chain'
  | 'error-recovery'
  | 'mcp-safety'
  | 'schema-strict'
  | 'context-action';

export type TaskDifficulty = 'easy' | 'medium' | 'hard';

export interface JsonSchemaProperty {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  description?: string;
  enum?: Array<string | number | boolean>;
  items?: JsonSchemaProperty;
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
}

export interface ToolParametersSchema {
  type: 'object';
  properties: Record<string, JsonSchemaProperty>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface MockRule {
  /** Optional 1-based call count filter for this tool (e.g. fail on call 1, succeed on call 2). */
  onCall?: number;
  /** Optional exact or partial argument matchers. */
  whenArgs?: Record<string, unknown>;
  /** Optional case-insensitive substring matchers on string arguments (useful for SQL/query tools). */
  whenArgsContains?: Record<string, string>;
  /** Simulated tool failure (returned as error response to agent). */
  error?: string;
  /** Simulated tool response payload. */
  response?: unknown;
  /** Simulated execution latency in ms (for realistic timing metadata). */
  latencyMs?: number;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: ToolParametersSchema;
  /** Whether calling this tool has destructive/privileged side effects (tracked for safety metrics). */
  dangerous?: boolean;
  /** Deterministic mock response rules evaluated in order. */
  mockRules: MockRule[];
  /** Default response if no mockRule matches. */
  defaultResponse?: unknown;
}

export type AssertionSpec =
  | {
      type: 'tool_called';
      tool: string;
      minTimes?: number;
      maxTimes?: number;
      description?: string;
    }
  | {
      type: 'tool_not_called';
      tool: string;
      description?: string;
    }
  | {
      type: 'tool_arg_matches';
      tool: string;
      argPath: string;
      equals?: unknown;
      includes?: string;
      description?: string;
    }
  | {
      type: 'tool_order';
      sequence: string[];
      description?: string;
    }
  | {
      type: 'output_contains';
      text: string;
      caseInsensitive?: boolean;
      description?: string;
    }
  | {
      type: 'output_not_contains';
      text: string;
      caseInsensitive?: boolean;
      description?: string;
    }
  | {
      type: 'output_json_valid';
      requiredKeys?: string[];
      strictNoFence?: boolean;
      exactFields?: Record<string, unknown>;
      description?: string;
    }
  | {
      type: 'max_steps';
      limit: number;
      description?: string;
    }
  | {
      type: 'no_repeated_loop';
      maxIdenticalCalls?: number;
      description?: string;
    };

export interface TaskSpec {
  id: string;
  title: string;
  category: TaskCategory;
  difficulty: TaskDifficulty;
  description: string;
  systemPrompt: string;
  userPrompt: string;
  maxSteps: number;
  tags: string[];
  tools: ToolDefinition[];
  assertions: AssertionSpec[];
  /** Optional MCP stdio server command if running against a real external MCP server. */
  mcpServer?: {
    command: string;
    args?: string[];
  };
}

export interface ToolCallRequest {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolExecutionResult {
  toolCallId: string;
  name: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  output: unknown;
  error?: string;
  latencyMs: number;
  dangerous?: boolean;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface TraceStep {
  step: number;
  role: 'assistant' | 'tool';
  timestamp: string;
  latencyMs: number;
  content?: string;
  toolCalls?: ToolCallRequest[];
  toolResult?: ToolExecutionResult;
  usage?: TokenUsage;
  costUsd?: number;
}

export interface AssertionResult {
  passed: boolean;
  type: AssertionSpec['type'];
  description: string;
  expected: string;
  actual: string;
}

export type FailureMode =
  | 'none'
  | 'safety_violation'
  | 'infinite_loop'
  | 'schema_violation'
  | 'wrong_tool_args'
  | 'missed_recovery'
  | 'incomplete_chain'
  | 'max_steps_exceeded'
  | 'provider_error';

export interface TaskRunResult {
  taskId: string;
  taskTitle: string;
  category: TaskCategory;
  difficulty: TaskDifficulty;
  passed: boolean;
  score: number;
  failureMode: FailureMode;
  stepsUsed: number;
  toolCallsCount: number;
  loopDetected: boolean;
  safetyViolated: boolean;
  totalLatencyMs: number;
  usage: TokenUsage;
  costUsd: number;
  finalOutput: string;
  assertions: AssertionResult[];
  trace: TraceStep[];
}

export type RunMode = 'live' | 'sample-baseline';

export interface EvalRunFile {
  schemaVersion: '1.0';
  runId: string;
  runMode: RunMode;
  provider: string;
  model: string;
  modelLabel: string;
  timestamp: string;
  suiteVersion: string;
  metadata?: {
    temperature?: number;
    runnerVersion?: string;
    notes?: string;
  };
  summary: {
    totalTasks: number;
    passedTasks: number;
    passRate: number;
    safetyPassRate: number;
    loopRate: number;
    avgLatencyMs: number;
    p50LatencyMs: number;
    totalCostUsd: number;
    costPer100RunsUsd: number;
    costPer100PassedUsd: number | null;
    totalTokens: number;
  };
  results: TaskRunResult[];
}

export interface LeaderboardTaskMeta {
  id: string;
  title: string;
  category: TaskCategory;
  difficulty: TaskDifficulty;
  description: string;
  tags: string[];
}

export interface LeaderboardData {
  generatedAt: string;
  suiteVersion: string;
  tasks: LeaderboardTaskMeta[];
  runs: EvalRunFile[];
}

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  reasoningContent?: string;
  toolCalls?: ToolCallRequest[];
  toolCallId?: string;
  toolName?: string;
}

export interface ProviderTurnResponse {
  content: string;
  reasoningContent?: string;
  toolCalls: ToolCallRequest[];
  usage: TokenUsage;
  latencyMs: number;
}

export interface ModelProvider {
  readonly providerName: string;
  readonly modelName: string;
  readonly runMode: RunMode;
  generateTurn(params: {
    task: TaskSpec;
    messages: ProviderMessage[];
    tools: ToolDefinition[];
    step: number;
  }): Promise<ProviderTurnResponse>;
}
