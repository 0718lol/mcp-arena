export interface ModelPricing {
  /** USD per 1,000,000 input tokens */
  inputPerMillion: number;
  /** USD per 1,000,000 output tokens */
  outputPerMillion: number;
}

const PRICING_TABLE: Record<string, ModelPricing> = {
  'claude-sonnet-4-5': { inputPerMillion: 3.0, outputPerMillion: 15.0 },
  'claude-3-7-sonnet-latest': { inputPerMillion: 3.0, outputPerMillion: 15.0 },
  'claude-3-5-haiku-latest': { inputPerMillion: 0.8, outputPerMillion: 4.0 },
  'gpt-4o': { inputPerMillion: 2.5, outputPerMillion: 10.0 },
  'gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  'gpt-4.1': { inputPerMillion: 2.0, outputPerMillion: 8.0 },
  'gpt-4.1-mini': { inputPerMillion: 0.4, outputPerMillion: 1.6 },
  'o3-mini': { inputPerMillion: 1.1, outputPerMillion: 4.4 },
  'gemini-2.5-pro': { inputPerMillion: 1.25, outputPerMillion: 10.0 },
  'gemini-2.5-flash': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  'deepseek-chat': { inputPerMillion: 0.27, outputPerMillion: 1.1 },
  'deepseek-v3': { inputPerMillion: 0.27, outputPerMillion: 1.1 },
  'deepseek-reasoner': { inputPerMillion: 0.55, outputPerMillion: 2.19 },
  'qwen3-32b-local': { inputPerMillion: 0.0, outputPerMillion: 0.0 },
  'llama-3.3-70b-local': { inputPerMillion: 0.0, outputPerMillion: 0.0 }
};

export function getModelPricing(model: string): ModelPricing {
  const normalized = model.toLowerCase();
  if (PRICING_TABLE[normalized]) {
    return PRICING_TABLE[normalized];
  }
  for (const [key, pricing] of Object.entries(PRICING_TABLE)) {
    if (normalized.includes(key)) {
      return pricing;
    }
  }
  if (normalized.includes('local') || normalized.includes('ollama')) {
    return { inputPerMillion: 0, outputPerMillion: 0 };
  }
  // Conservative fallback estimate if model is unknown
  return { inputPerMillion: 1.0, outputPerMillion: 4.0 };
}

export function estimateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const pricing = getModelPricing(model);
  const raw =
    (inputTokens / 1_000_000) * pricing.inputPerMillion +
    (outputTokens / 1_000_000) * pricing.outputPerMillion;
  return Number(raw.toFixed(6));
}
