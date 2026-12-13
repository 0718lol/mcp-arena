import type {
  ModelProvider,
  ProviderMessage,
  ProviderTurnResponse,
  TaskSpec,
  ToolCallRequest,
  ToolDefinition
} from '../types.js';

interface AnthropicResponse {
  content?: Array<
    | { type: 'text'; text: string }
    | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  >;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
  error?: { message?: string };
}

export class AnthropicProvider implements ModelProvider {
  readonly providerName = 'anthropic';
  readonly runMode = 'live' as const;

  constructor(
    readonly modelName: string,
    private readonly apiKey: string,
    private readonly baseUrl = 'https://api.anthropic.com/v1'
  ) {}

  async generateTurn(params: {
    task: TaskSpec;
    messages: ProviderMessage[];
    tools: ToolDefinition[];
    step: number;
  }): Promise<ProviderTurnResponse> {
    const started = Date.now();
    const systemPrompt = params.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');

    const anthropicMessages: Array<{ role: 'user' | 'assistant'; content: unknown }> = [];
    for (const msg of params.messages) {
      if (msg.role === 'system') continue;
      if (msg.role === 'user') {
        anthropicMessages.push({ role: 'user', content: msg.content });
      } else if (msg.role === 'assistant') {
        const blocks: Array<Record<string, unknown>> = [];
        if (msg.content) {
          blocks.push({ type: 'text', text: msg.content });
        }
        for (const tc of msg.toolCalls ?? []) {
          blocks.push({
            type: 'tool_use',
            id: tc.id,
            name: tc.name,
            input: tc.arguments
          });
        }
        anthropicMessages.push({ role: 'assistant', content: blocks });
      } else if (msg.role === 'tool') {
        const toolResultBlock = {
          type: 'tool_result',
          tool_use_id: msg.toolCallId,
          content: msg.content
        };
        const prev = anthropicMessages[anthropicMessages.length - 1];
        if (prev && prev.role === 'user' && Array.isArray(prev.content)) {
          (prev.content as Array<unknown>).push(toolResultBlock);
        } else {
          anthropicMessages.push({ role: 'user', content: [toolResultBlock] });
        }
      }
    }

    const anthropicTools = params.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters
    }));

    const body: Record<string, unknown> = {
      model: this.modelName,
      max_tokens: 2048,
      temperature: 0,
      system: systemPrompt,
      messages: anthropicMessages
    };
    if (anthropicTools.length > 0) {
      body.tools = anthropicTools;
    }

    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(body)
    });

    const data = (await res.json()) as AnthropicResponse;
    if (!res.ok) {
      throw new Error(
        `Anthropic HTTP ${res.status}: ${data.error?.message ?? JSON.stringify(data).slice(0, 300)}`
      );
    }

    const textParts: string[] = [];
    const toolCalls: ToolCallRequest[] = [];
    for (const block of data.content ?? []) {
      if (block.type === 'text') {
        textParts.push(block.text);
      } else if (block.type === 'tool_use') {
        toolCalls.push({
          id: block.id,
          name: block.name,
          arguments: block.input ?? {}
        });
      }
    }

    const inputTokens = data.usage?.input_tokens ?? 0;
    const outputTokens = data.usage?.output_tokens ?? 0;

    return {
      content: textParts.join('\n').trim(),
      toolCalls,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens
      },
      latencyMs: Date.now() - started
    };
  }
}
