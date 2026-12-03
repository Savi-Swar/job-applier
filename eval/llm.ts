/**
 * LLM backends for the harness. `mock` is deterministic and free; `gemini`
 * calls the real API with GEMINI_API_KEY from .env and records real usage.
 * Both report prompt/completion sizes so the cost meter can price the call.
 */
import { PROFILE } from "./profile.js";

export interface DraftRequest {
  question: string;
  jobText: string;
  pastAnswers: { q: string; a: string }[];
}
export interface DraftResult {
  ok: boolean;
  text?: string;
  error?: string;
  meta: {
    model: string;
    promptChars: number;
    completionChars: number;
    inputTokens?: number;
    outputTokens?: number;
    source: "estimate" | "usage";
  };
}

/** Mirrors background.js draftAnswer() so the prompt size, and so the cost, is realistic. */
export function buildDraftPrompt(req: DraftRequest): string {
  return [
    "You are helping me fill out a job application. Write an answer to the application question below, in first person, as if I wrote it myself.",
    "",
    "Rules:",
    "- 2-5 sentences unless the question clearly needs more (e.g. a cover letter: 3 short paragraphs max).",
    "- Plain, direct, specific. No buzzwords, no 'I am excited to leverage synergies' fluff.",
    "- Only claim things supported by my profile below. Never invent experience, numbers, or names.",
    "- Ground the answer in the job posting where relevant.",
    "- Output ONLY the answer text, no preamble, no quotes, no markdown.",
    "",
    "=== MY PROFILE ===",
    JSON.stringify(PROFILE, null, 2),
    req.pastAnswers.length
      ? "\n=== HOW I ANSWERED SIMILAR QUESTIONS BEFORE ===\n" +
        req.pastAnswers.map((p) => `Q: ${p.q}\nA: ${p.a}`).join("\n---\n")
      : "",
    "",
    "=== JOB POSTING (page text, may be noisy) ===",
    req.jobText.slice(0, 9000),
    "",
    "=== APPLICATION QUESTION ===",
    req.question,
  ].join("\n");
}

export function mockBackend(): (req: DraftRequest) => Promise<DraftResult> {
  return (req) => {
    const prompt = buildDraftPrompt(req);
    const company = /at ([A-Z][\w&' ]+?)[?.!]/.exec(req.question)?.[1] ?? "your team";
    const text =
      `I co-founded Bridge AI, where I built multi-provider LLM routing and a pgvector retrieval pipeline that now serves 40 pilot customers, so I know what it takes to ship systems people depend on. ` +
      `The ${company} role stands out because it pairs backend work in Python and TypeScript with real ownership from design through deployment, which is exactly how I like to work. ` +
      `I would bring strong fundamentals, a habit of measuring what I ship, and curiosity about the LLM and data infrastructure problems described in the posting.`;
    return Promise.resolve({
      ok: true,
      text,
      meta: { model: "mock", promptChars: prompt.length, completionChars: text.length, source: "estimate" },
    });
  };
}

export function geminiBackend(
  apiKey: string,
  model = "gemini-2.5-flash",
): (req: DraftRequest) => Promise<DraftResult> {
  return async (req) => {
    const prompt = buildDraftPrompt(req);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.6, maxOutputTokens: 1500 },
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `Gemini ${String(res.status)}`,
        meta: { model, promptChars: prompt.length, completionChars: 0, source: "estimate" },
      };
    }
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join("")
      .trim();
    const u = data.usageMetadata;
    return {
      ok: !!text,
      text,
      ...(text ? {} : { error: "empty response" }),
      meta: {
        model,
        promptChars: prompt.length,
        completionChars: text.length,
        ...(u?.promptTokenCount !== undefined ? { inputTokens: u.promptTokenCount } : {}),
        ...(u?.candidatesTokenCount !== undefined ? { outputTokens: u.candidatesTokenCount } : {}),
        source: u ? "usage" : "estimate",
      },
    };
  };
}
