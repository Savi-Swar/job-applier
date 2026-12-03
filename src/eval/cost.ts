/**
 * Cost meter. Prices are list prices per million tokens in USD and are config,
 * not truth: edit PRICES when a provider changes them and bump `checked`.
 */

export interface Price {
  inputPerM: number;
  outputPerM: number;
  /** ISO date the price was last checked against the provider's page. */
  checked: string;
}

export const PRICES: Readonly<Record<string, Price>> = Object.freeze({
  "gemini-2.5-flash": { inputPerM: 0.3, outputPerM: 2.5, checked: "2026-12-02" },
  "gemini-2.5-flash-lite": { inputPerM: 0.1, outputPerM: 0.4, checked: "2026-12-02" },
  "gemini-flash-latest": { inputPerM: 0.3, outputPerM: 2.5, checked: "2026-12-02" },
  "gemini-flash-lite-latest": { inputPerM: 0.1, outputPerM: 0.4, checked: "2026-12-02" },
  "claude-haiku-4-5": { inputPerM: 1.0, outputPerM: 5.0, checked: "2026-12-02" },
  mock: { inputPerM: 0.3, outputPerM: 2.5, checked: "2026-12-02" }, // priced as gemini-2.5-flash
});

export const DEFAULT_MODEL = "gemini-2.5-flash";

/** Rough token estimate when the provider returns no usage: ~4 chars per token for English. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export interface LlmCall {
  model: string;
  inputTokens: number;
  outputTokens: number;
  usd: number;
  /** "usage" when the provider reported token counts, "estimate" when derived from chars. */
  source: "usage" | "estimate";
  latencyMs?: number;
}

export function priceCall(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model] ?? PRICES[DEFAULT_MODEL];
  if (!p) throw new Error(`No price for ${model}`);
  return (inputTokens * p.inputPerM + outputTokens * p.outputPerM) / 1_000_000;
}

export class CostMeter {
  readonly #calls: LlmCall[] = [];

  record(call: Omit<LlmCall, "usd">): LlmCall {
    const full: LlmCall = { ...call, usd: priceCall(call.model, call.inputTokens, call.outputTokens) };
    this.#calls.push(full);
    return full;
  }

  /** Convenience for the mock backend: price from the texts themselves. */
  recordEstimate(model: string, prompt: string, completion: string, latencyMs?: number): LlmCall {
    return this.record({
      model,
      inputTokens: estimateTokens(prompt),
      outputTokens: estimateTokens(completion),
      source: "estimate",
      ...(latencyMs !== undefined ? { latencyMs } : {}),
    });
  }

  get calls(): readonly LlmCall[] {
    return this.#calls;
  }

  total(): { usd: number; inputTokens: number; outputTokens: number; calls: number } {
    return this.#calls.reduce(
      (acc, c) => ({
        usd: acc.usd + c.usd,
        inputTokens: acc.inputTokens + c.inputTokens,
        outputTokens: acc.outputTokens + c.outputTokens,
        calls: acc.calls + 1,
      }),
      { usd: 0, inputTokens: 0, outputTokens: 0, calls: 0 },
    );
  }

  reset(): void {
    this.#calls.length = 0;
  }
}

export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}
