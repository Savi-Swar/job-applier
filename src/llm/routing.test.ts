import { describe, expect, it } from "vitest";
import { LONG_PROMPT_CHARS, MODELS, MODEL_PRICES, estimateUsd, orderModels } from "./routing.js";

describe("model routing", () => {
  it("tries the cheap model first for short drafts and structured work", () => {
    expect(orderModels({ kind: "draft", promptChars: 1200 })[0]).toBe("gemini-flash-lite-latest");
    expect(orderModels({ kind: "json", promptChars: 3000 })[0]).toBe("gemini-flash-lite-latest");
    expect(orderModels({ kind: "analyze", promptChars: 3000 })[0]).toBe("gemini-flash-lite-latest");
  });

  it("tries the strong model first for long completions, long prompts, or a quality preference", () => {
    expect(orderModels({ kind: "task", promptChars: 500, long: true })[0]).toBe("gemini-flash-latest");
    expect(orderModels({ kind: "draft", promptChars: LONG_PROMPT_CHARS + 1 })[0]).toBe("gemini-flash-latest");
    expect(orderModels({ kind: "draft", promptChars: 100, preference: "quality" })[0]).toBe(
      "gemini-flash-latest",
    );
  });

  it("always returns every model exactly once so quota exhaustion falls through", () => {
    for (const input of [
      { kind: "draft" as const, promptChars: 10 },
      { kind: "task" as const, promptChars: 10, long: true },
      { kind: "json" as const, promptChars: 99_999, preference: "quality" as const },
    ]) {
      const order = orderModels(input);
      expect([...order].sort()).toEqual([...MODELS].sort());
    }
  });

  it("the cheap-first order is cheaper at list price for a typical draft", () => {
    const cheap = estimateUsd(
      orderModels({ kind: "draft", promptChars: 2000 })[0] ?? "gemini-flash-latest",
      2000,
      600,
    );
    const strong = estimateUsd("gemini-flash-latest", 2000, 600);
    expect(cheap).toBeLessThan(strong);
    expect(Object.keys(MODEL_PRICES)).toHaveLength(MODELS.length);
  });
});
