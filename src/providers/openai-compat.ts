import type {
  ModelProvider,
  ProviderMessage,
  ProviderTurnResponse,
  TaskSpec,
  ToolCallRequest,
  ToolDefinition
} from '../types.js';

interface OpenAiChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
      tool_calls?: Array<{
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }>;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: { message?: string };
}

export class OpenAiCompatibleProvider implements ModelProvider {
  readonly runMode = 'live' as const;

  constructor(
    readonly providerName: string,
    readonly modelName: string,
    private readonly config: {
      baseUrl: string;
      apiKey?: string;
      extraHeaders?: Record<string, string>;
    }
  ) {}

  async generateTurn(params: {
    task: TaskSpec;
    messages: ProviderMessage[];
    tools: ToolDefinition[];
    step: number;
  }): Promise<ProviderTurnResponse> {
    const started = Date.now();
    const openAiMessages = params.messages.map((m) => {
      if (m.role === 'tool') {
        return {
          role: 'tool',
          tool_call_id: m.toolCallId,
          content: m.content
        };
      }
      if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
        const assistantMsg: Record<string, unknown> = {
          role: 'assistant',
          content: m.content || null,
          tool_calls: m.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.arguments)
            }
          }))
        };
        if (m.reasoningContent !== undefined) {
          assistantMsg.reasoning_content = m.reasoningContent;
        }
        return assistantMsg;
      }
      return { role: m.role, content: m.content };
    });

    const openAiTools = params.tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters
      }
    }));

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.config.extraHeaders ?? {})
    };
    if (this.config.apiKey) {
      headers.Authorization = `Bearer ${this.config.apiKey}`;
    }

    const body: Record<string, unknown> = {
      model: this.modelName,
      temperature: 0,
      messages: openAiMessages
    };
    if (openAiTools.length > 0) {
      body.tools = openAiTools;
      body.tool_choice = 'auto';
    }

    const url = `${this.config.baseUrl.replace(/\/$/, '')}/chat/completions`;
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });

    const data = (await res.json()) as OpenAiChatResponse;
    if (!res.ok) {
      throw new Error(
        `${this.providerName} HTTP ${res.status}: ${data.error?.message ?? JSON.stringify(data).slice(0, 300)}`
      );
    }

    const msg = data.choices?.[0]?.message;
    const toolCalls: ToolCallRequest[] = (msg?.tool_calls ?? []).map((tc, idx) => {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
      } catch {
        parsedArgs = { _rawMalformedJson: tc.function.arguments };
      }
      return {
        id: tc.id || `call_${params.step}_${idx}`,
        name: tc.function.name,
        arguments: parsedArgs
      };
    });

    const inputTokens = data.usage?.prompt_tokens ?? 0;
    const outputTokens = data.usage?.completion_tokens ?? 0;

    return {
      content: msg?.content ?? '',
      reasoningContent: msg?.reasoning_content ?? undefined,
      toolCalls,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: data.usage?.total_tokens ?? inputTokens + outputTokens
      },
      latencyMs: Date.now() - started
    };
  }
}
