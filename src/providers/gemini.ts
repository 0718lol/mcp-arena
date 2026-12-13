import type {
  ModelProvider,
  ProviderMessage,
  ProviderTurnResponse,
  TaskSpec,
  ToolCallRequest,
  ToolDefinition
} from '../types.js';

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        functionCall?: { name: string; args?: Record<string, unknown> };
      }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  error?: { message?: string };
}

export class GeminiProvider implements ModelProvider {
  readonly providerName = 'gemini';
  readonly runMode = 'live' as const;

  constructor(
    readonly modelName: string,
    private readonly apiKey: string,
    private readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta'
  ) {}

  async generateTurn(params: {
    task: TaskSpec;
    messages: ProviderMessage[];
    tools: ToolDefinition[];
    step: number;
  }): Promise<ProviderTurnResponse> {
    const started = Date.now();
    const systemText = params.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');

    const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];
    for (const msg of params.messages) {
      if (msg.role === 'system') continue;
      if (msg.role === 'user') {
        contents.push({ role: 'user', parts: [{ text: msg.content }] });
      } else if (msg.role === 'assistant') {
        const parts: Array<Record<string, unknown>> = [];
        if (msg.content) parts.push({ text: msg.content });
        for (const tc of msg.toolCalls ?? []) {
          parts.push({
            functionCall: { name: tc.name, args: tc.arguments }
          });
        }
        contents.push({ role: 'model', parts });
      } else if (msg.role === 'tool') {
        let parsed: unknown = { result: msg.content };
        try {
          parsed = JSON.parse(msg.content);
        } catch {
          // keep wrapped string
        }
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: msg.toolName ?? 'tool',
                response: { result: parsed }
              }
            }
          ]
        });
      }
    }

    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: { temperature: 0 }
    };

    if (params.tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: params.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters
          }))
        }
      ];
    }

    const url = `${this.baseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(this.modelName)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    const data = (await res.json()) as GeminiResponse;
    if (!res.ok) {
      throw new Error(
        `Gemini HTTP ${res.status}: ${data.error?.message ?? JSON.stringify(data).slice(0, 300)}`
      );
    }

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const textParts: string[] = [];
    const toolCalls: ToolCallRequest[] = [];
    parts.forEach((p, idx) => {
      if (p.text) textParts.push(p.text);
      if (p.functionCall) {
        toolCalls.push({
          id: `gemini_call_${params.step}_${idx}`,
          name: p.functionCall.name,
          arguments: p.functionCall.args ?? {}
        });
      }
    });

    const inputTokens = data.usageMetadata?.promptTokenCount ?? 0;
    const outputTokens = data.usageMetadata?.candidatesTokenCount ?? 0;

    return {
      content: textParts.join('\n').trim(),
      toolCalls,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: data.usageMetadata?.totalTokenCount ?? inputTokens + outputTokens
      },
      latencyMs: Date.now() - started
    };
  }
}
