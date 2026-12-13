export type Price = { input: number; output: number };

export const PRICES_CHECKED = "2026-12-13";

const DEFAULT_PRICES: Record<string, Price> = {
  "openai/gpt-oss-20b": { input: 0.17, output: 0.36 },
  "openai/gpt-oss-120b": { input: 0.33, output: 0.71 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
};

let prices: Record<string, Price> = DEFAULT_PRICES;

export function configurePrices(overrides: Record<string, Price> = {}) {
  prices = { ...DEFAULT_PRICES, ...overrides };
}

export function priceOf(model: string): Price | null {
  return prices[model] ?? null;
}

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const price = priceOf(model);
  if (!price) return 0;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
