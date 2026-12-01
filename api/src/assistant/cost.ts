// What a model call cost, from the token usage the Claude API returns. Used for the agency budget (part 10).

export interface ModelPrice {
  /** USD per million input tokens. */
  input: number;
  /** USD per million output tokens. */
  output: number;
}

// First-party API prices, USD per million tokens (checked 2026-12-01).
// Haiku 5.5's price doubles for prompts over 100K tokens.
const PRICES: Record<string, { base: ModelPrice; longContext?: { aboveInputTokens: number; price: ModelPrice } }> = {
  'claude-haiku-5-5': {
    base: { input: 0.1, output: 0.5 },
    longContext: { aboveInputTokens: 100_000, price: { input: 0.5, output: 2.5 } },
  },
  'claude-sonnet-5-5': { base: { input: 2, output: 10 } },
  'claude-opus-5-5': { base: { input: 4, output: 20 } },
};

/** For a model missing from the table, charge the most expensive known rate: never under-count spend. */
const FALLBACK: ModelPrice = { input: 4, output: 20 };

const CACHE_WRITE_MULTIPLIER = 1.25;
const CACHE_READ_MULTIPLIER = 0.1;

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

export function priceFor(model: string, promptTokens: number): ModelPrice {
  const entry = PRICES[model];
  if (!entry) return FALLBACK;
  if (entry.longContext && promptTokens > entry.longContext.aboveInputTokens) return entry.longContext.price;
  return entry.base;
}

/** USD for one model call, rounded to 6 decimals. */
export function callCostUsd(model: string, usage: TokenUsage): number {
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  const price = priceFor(model, usage.input_tokens + cacheWrite + cacheRead);
  const usd =
    (usage.input_tokens * price.input +
      cacheWrite * price.input * CACHE_WRITE_MULTIPLIER +
      cacheRead * price.input * CACHE_READ_MULTIPLIER +
      usage.output_tokens * price.output) /
    1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}
