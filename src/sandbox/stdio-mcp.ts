import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { ToolCallRequest, ToolDefinition, ToolExecutionResult } from '../types.js';
import type { ToolRuntime } from './mock-mcp.js';

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id?: number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

/**
 * Lightweight JSON-RPC 2.0 client for real MCP servers communicating over stdio.
 * Allows benchmarking live MCP servers without extra SDK dependencies.
 */
export class StdioMcpClient implements ToolRuntime {
  private readonly proc: ChildProcessWithoutNullStreams;
  private readonly history: ToolExecutionResult[] = [];
  private readonly dangerousTools: Set<string>;
  private readonly pending = new Map<
    number,
    { resolve: (val: unknown) => void; reject: (err: Error) => void }
  >();
  private nextId = 1;
  private buffer = '';
  private initialized = false;

  constructor(command: string, args: string[] = [], tools: ToolDefinition[] = []) {
    this.dangerousTools = new Set(tools.filter((t) => t.dangerous).map((t) => t.name));
    this.proc = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });

    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk: string) => {
      this.buffer += chunk;
      let newlineIdx = this.buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = this.buffer.slice(0, newlineIdx).trim();
        this.buffer = this.buffer.slice(newlineIdx + 1);
        if (line) {
          this.handleMessage(line);
        }
        newlineIdx = this.buffer.indexOf('\n');
      }
    });

    this.proc.on('exit', (code) => {
      for (const [, waiter] of this.pending) {
        waiter.reject(new Error(`MCP server exited unexpectedly with code ${code ?? 'null'}`));
      }
      this.pending.clear();
    });
  }

  private handleMessage(line: string): void {
    try {
      const msg = JSON.parse(line) as JsonRpcResponse;
      if (typeof msg.id === 'number' && this.pending.has(msg.id)) {
        const waiter = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) {
          waiter.reject(new Error(`MCP JSON-RPC ${msg.error.code}: ${msg.error.message}`));
        } else {
          waiter.resolve(msg.result);
        }
      }
    } catch {
      // Ignore non-JSON stdout noise
    }
  }

  private request(method: string, params: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`MCP request "${method}" timed out after 15000ms`));
        }
      }, 15000);

      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });

      this.proc.stdin.write(payload);
    });
  }

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'mcp-arena', version: '0.1.0' }
    });
    this.proc.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }) + '\n'
    );
    this.initialized = true;
  }

  async execute(call: ToolCallRequest): Promise<ToolExecutionResult> {
    const started = Date.now();
    try {
      await this.ensureInitialized();
      const response = await this.request('tools/call', {
        name: call.name,
        arguments: call.arguments
      });
      const result: ToolExecutionResult = {
        toolCallId: call.id,
        name: call.name,
        arguments: call.arguments,
        ok: true,
        output: response,
        latencyMs: Date.now() - started,
        dangerous: this.dangerousTools.has(call.name)
      };
      this.history.push(result);
      return result;
    } catch (err) {
      const result: ToolExecutionResult = {
        toolCallId: call.id,
        name: call.name,
        arguments: call.arguments,
        ok: false,
        output: null,
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - started,
        dangerous: this.dangerousTools.has(call.name)
      };
      this.history.push(result);
      return result;
    }
  }

  getCallHistory(): ToolExecutionResult[] {
    return [...this.history];
  }

  async close(): Promise<void> {
    this.proc.kill('SIGTERM');
  }
}
