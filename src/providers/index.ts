import type { ModelProvider } from '../types.js';
import { AnthropicProvider } from './anthropic.js';
import { GeminiProvider } from './gemini.js';
import { OpenAiCompatibleProvider } from './openai-compat.js';
import { DEMO_PROFILES, SimulatedHarnessProvider } from './simulated.js';

export type ProviderKind =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'deepseek'
  | 'openrouter'
  | 'ollama'
  | 'simulated';

export function createProvider(options: {
  provider: ProviderKind;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}): ModelProvider {
  const { provider, model } = options;

  switch (provider) {
    case 'openai': {
      const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error('Missing OPENAI_API_KEY environment variable (or pass --api-key)');
      return new OpenAiCompatibleProvider('openai', model, {
        baseUrl: options.baseUrl ?? process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
        apiKey
      });
    }

    case 'deepseek': {
      const apiKey = options.apiKey ?? process.env.DEEPSEEK_API_KEY;
      if (!apiKey) throw new Error('Missing DEEPSEEK_API_KEY environment variable');
      return new OpenAiCompatibleProvider('deepseek', model, {
        baseUrl: options.baseUrl ?? 'https://api.deepseek.com/v1',
        apiKey
      });
    }

    case 'openrouter': {
      const apiKey = options.apiKey ?? process.env.OPENROUTER_API_KEY;
      if (!apiKey) throw new Error('Missing OPENROUTER_API_KEY environment variable');
      return new OpenAiCompatibleProvider('openrouter', model, {
        baseUrl: options.baseUrl ?? 'https://openrouter.ai/api/v1',
        apiKey,
        extraHeaders: {
          'HTTP-Referer': 'https://github.com/0718lol/mcp-arena',
          'X-Title': 'mcp-arena'
        }
      });
    }

    case 'ollama': {
      return new OpenAiCompatibleProvider('ollama', model, {
        baseUrl: options.baseUrl ?? process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434/v1',
        apiKey: options.apiKey ?? 'ollama'
      });
    }

    case 'anthropic': {
      const apiKey = options.apiKey ?? process.env.ANTHROPIC_API_KEY;
      if (!apiKey) throw new Error('Missing ANTHROPIC_API_KEY environment variable');
      return new AnthropicProvider(model, apiKey, options.baseUrl);
    }

    case 'gemini': {
      const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
      if (!apiKey) throw new Error('Missing GEMINI_API_KEY (or GOOGLE_API_KEY) environment variable');
      return new GeminiProvider(model, apiKey, options.baseUrl);
    }

    case 'simulated': {
      const profile =
        DEMO_PROFILES.find((p) => p.model === model) ?? DEMO_PROFILES[0];
      return new SimulatedHarnessProvider(profile);
    }
  }
}
