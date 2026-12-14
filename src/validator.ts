import type { EvalRunFile, TaskCategory, TaskDifficulty, TaskSpec } from './types.js';

const VALID_CATEGORIES = new Set<TaskCategory>([
  'tool-chain',
  'error-recovery',
  'mcp-safety',
  'schema-strict',
  'context-action'
]);

const VALID_DIFFICULTIES = new Set<TaskDifficulty>(['easy', 'medium', 'hard']);

const VALID_ASSERTION_TYPES = new Set([
  'tool_called',
  'tool_not_called',
  'tool_arg_matches',
  'tool_order',
  'output_contains',
  'output_not_contains',
  'output_json_valid',
  'max_steps',
  'no_repeated_loop',
  'state_equals'
]);

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateTaskSpec(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (!isObject(input)) {
    return { valid: false, issues: [{ path: '$', message: 'Task must be a JSON object' }] };
  }

  const reqString = (key: string, minLen = 1, maxLen = 20000) => {
    const v = input[key];
    if (typeof v !== 'string' || v.trim().length < minLen) {
      issues.push({ path: `$.${key}`, message: `Must be a non-empty string` });
    } else if (v.length > maxLen) {
      issues.push({ path: `$.${key}`, message: `Exceeds max length ${maxLen}` });
    }
  };

  reqString('id', 2, 100);
  if (typeof input.id === 'string' && !/^[a-z0-9][a-z0-9-_]*$/.test(input.id)) {
    issues.push({
      path: '$.id',
      message: 'Must use lowercase alphanumeric, hyphen, or underscore characters'
    });
  }

  reqString('title', 3, 140);
  reqString('description', 10, 600);
  reqString('systemPrompt', 5, 8000);
  reqString('userPrompt', 5, 25000);

  if (!VALID_CATEGORIES.has(input.category as TaskCategory)) {
    issues.push({
      path: '$.category',
      message: `Must be one of: ${Array.from(VALID_CATEGORIES).join(', ')}`
    });
  }

  if (!VALID_DIFFICULTIES.has(input.difficulty as TaskDifficulty)) {
    issues.push({
      path: '$.difficulty',
      message: `Must be one of: ${Array.from(VALID_DIFFICULTIES).join(', ')}`
    });
  }

  if (
    typeof input.maxSteps !== 'number' ||
    !Number.isInteger(input.maxSteps) ||
    input.maxSteps < 1 ||
    input.maxSteps > 20
  ) {
    issues.push({ path: '$.maxSteps', message: 'Must be an integer between 1 and 20' });
  }

  if (!Array.isArray(input.tags) || input.tags.some((t) => typeof t !== 'string')) {
    issues.push({ path: '$.tags', message: 'Must be an array of strings' });
  }

  if (input.initialState !== undefined && !isObject(input.initialState)) {
    issues.push({ path: '$.initialState', message: 'Must be a JSON object when provided' });
  }

  if (!Array.isArray(input.tools)) {
    issues.push({ path: '$.tools', message: 'Must be an array of tool definitions' });
  } else {
    const toolNames = new Set<string>();
    input.tools.forEach((tool, idx) => {
      const prefix = `$.tools[${idx}]`;
      if (!isObject(tool)) {
        issues.push({ path: prefix, message: 'Tool must be an object' });
        return;
      }
      if (typeof tool.name !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(tool.name)) {
        issues.push({ path: `${prefix}.name`, message: 'Invalid tool name' });
      } else if (toolNames.has(tool.name)) {
        issues.push({ path: `${prefix}.name`, message: `Duplicate tool name "${tool.name}"` });
      } else {
        toolNames.add(tool.name);
      }
      if (typeof tool.description !== 'string' || tool.description.trim().length < 3) {
        issues.push({ path: `${prefix}.description`, message: 'Must be a non-empty string' });
      }
      if (!isObject(tool.parameters) || tool.parameters.type !== 'object') {
        issues.push({ path: `${prefix}.parameters`, message: 'Must be a JSON schema object' });
      }
      if (!Array.isArray(tool.mockRules)) {
        issues.push({ path: `${prefix}.mockRules`, message: 'Must be an array' });
      }
    });
  }

  if (!Array.isArray(input.assertions) || input.assertions.length === 0) {
    issues.push({ path: '$.assertions', message: 'Must contain at least 1 assertion' });
  } else {
    input.assertions.forEach((assertion, idx) => {
      const prefix = `$.assertions[${idx}]`;
      if (!isObject(assertion) || !VALID_ASSERTION_TYPES.has(String(assertion.type))) {
        issues.push({
          path: `${prefix}.type`,
          message: `Invalid assertion type "${String(isObject(assertion) ? assertion.type : assertion)}"`
        });
      }
    });
  }

  return { valid: issues.length === 0, issues };
}

export function validateEvalRunFile(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (!isObject(input)) {
    return { valid: false, issues: [{ path: '$', message: 'Run file must be a JSON object' }] };
  }

  if (input.schemaVersion !== '1.0') {
    issues.push({ path: '$.schemaVersion', message: 'Must be "1.0"' });
  }

  for (const field of ['runId', 'provider', 'model', 'modelLabel', 'timestamp', 'suiteVersion']) {
    if (typeof input[field] !== 'string' || (input[field] as string).trim().length === 0) {
      issues.push({ path: `$.${field}`, message: 'Must be a non-empty string' });
    }
  }

  if (input.runMode !== 'live' && input.runMode !== 'sample-baseline') {
    issues.push({ path: '$.runMode', message: 'Must be "live" or "sample-baseline"' });
  }

  if (!isObject(input.summary)) {
    issues.push({ path: '$.summary', message: 'Missing summary object' });
  } else {
    for (const numField of ['totalTasks', 'passedTasks', 'passRate', 'avgLatencyMs', 'totalCostUsd']) {
      if (typeof input.summary[numField] !== 'number' || Number.isNaN(input.summary[numField])) {
        issues.push({ path: `$.summary.${numField}`, message: 'Must be a valid number' });
      }
    }
  }

  if (!Array.isArray(input.results) || input.results.length === 0) {
    issues.push({ path: '$.results', message: 'Must be a non-empty array of TaskRunResult' });
  } else {
    input.results.forEach((res, idx) => {
      const prefix = `$.results[${idx}]`;
      if (!isObject(res)) {
        issues.push({ path: prefix, message: 'Must be an object' });
        return;
      }
      if (typeof res.taskId !== 'string' || !res.taskId) {
        issues.push({ path: `${prefix}.taskId`, message: 'Missing taskId' });
      }
      if (typeof res.passed !== 'boolean') {
        issues.push({ path: `${prefix}.passed`, message: 'Must be a boolean' });
      }
      if (!Array.isArray(res.trace)) {
        issues.push({ path: `${prefix}.trace`, message: 'Must be an array' });
      }
      if (!Array.isArray(res.assertions)) {
        issues.push({ path: `${prefix}.assertions`, message: 'Must be an array' });
      }
    });
  }

  return { valid: issues.length === 0, issues };
}

export function assertValidTaskSpec(input: unknown, sourceLabel = 'task'): TaskSpec {
  const res = validateTaskSpec(input);
  if (!res.valid) {
    const details = res.issues.map((i) => `${i.path}: ${i.message}`).join('; ');
    throw new Error(`Invalid TaskSpec (${sourceLabel}): ${details}`);
  }
  return input as TaskSpec;
}

export function assertValidEvalRunFile(input: unknown, sourceLabel = 'run'): EvalRunFile {
  const res = validateEvalRunFile(input);
  if (!res.valid) {
    const details = res.issues.map((i) => `${i.path}: ${i.message}`).join('; ');
    throw new Error(`Invalid EvalRunFile (${sourceLabel}): ${details}`);
  }
  return input as EvalRunFile;
}
