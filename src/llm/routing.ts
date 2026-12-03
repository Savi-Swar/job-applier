/**
 * Cost-aware model routing. Picks the order in which Gemini models are tried
 * for one call from the task kind, the prompt size and the user's preference.
 * The caller still falls through the list on quota or errors, so routing only
 * decides which model gets the first try: the cheap one for short, structured
 * work; the stronger one for essays and long postings.
 *
 * Prices (USD per million tokens, input/output) mirror extension/background.js
 * and src/eval/cost.ts. Edit all three together.
 */

export const MODELS = ["gemini-flash-latest", "gemini-flash-lite-latest", "gemini-2.0-flash"] as const;
export type ModelId = (typeof MODELS)[number];

export const MODEL_PRICES: Record<ModelId, readonly [number, number]> = {
  "gemini-flash-latest": [0.3, 2.5],
  "gemini-flash-lite-latest": [0.1, 0.4],
  "gemini-2.0-flash": [0.1, 0.4],
};

export type TaskKind = "draft" | "analyze" | "task" | "json";
export type Preference = "cost" | "quality";

export interface RouteInput {
  kind: TaskKind;
  promptChars: number;
  /** Caller asked for a long completion (cover letter, tailoring). */
  long?: boolean;
  preference?: Preference;
}

/** Prompts above this size carry a whole posting; the stronger model earns its price there. */
export const LONG_PROMPT_CHARS = 6_000;

/**
 * Order models for one call. Rules, in order:
 * - preference "quality": strongest first, always.
 * - long completions or long prompts: strongest first.
 * - "json" (structured extraction) and "analyze": cheap first; they are
 *   classification-shaped and the cheap model is good at them.
 * - short drafts (one screener question, a two-line answer): cheap first.
 * The remaining models follow so quota exhaustion still falls through.
 */
export function orderModels(input: RouteInput): ModelId[] {
  const pref = input.preference ?? "cost";
  const strongFirst: ModelId[] = ["gemini-flash-latest", "gemini-flash-lite-latest", "gemini-2.0-flash"];
  const cheapFirst: ModelId[] = ["gemini-flash-lite-latest", "gemini-2.0-flash", "gemini-flash-latest"];
  if (pref === "quality") return strongFirst;
  if (input.long || input.promptChars > LONG_PROMPT_CHARS) return strongFirst;
  return cheapFirst;
}

/** Estimated USD for a call at list price, from character counts (4 chars ≈ 1 token). */
export function estimateUsd(model: ModelId, promptChars: number, completionChars: number): number {
  const [pin, pout] = MODEL_PRICES[model];
  return (Math.ceil(promptChars / 4) * pin + Math.ceil(completionChars / 4) * pout) / 1e6;
}
