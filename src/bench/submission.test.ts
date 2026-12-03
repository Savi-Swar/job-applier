import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIndex, parseSubmission, rankEntries, type Submission } from "./submission.js";

const good: Submission = {
  agent: "job-applier",
  version: "2.1.0",
  date: "2026-12-03",
  by: "Savi-Swar",
  link: "https://github.com/Savi-Swar/job-applier",
  llm: "mock",
  curated: {
    flows: 62,
    successes: 62,
    fieldsCorrect: 678,
    fieldsTotal: 678,
    unconfirmedIrreversible: 0,
    submitsObserved: 4,
    submitsApproved: 4,
  },
  harnessCommit: "9a92207",
};

describe("benchmark submissions", () => {
  it("accepts a well-formed entry and rejects free text, unknown keys and impossible counts", () => {
    expect(parseSubmission(good)).toEqual(good);
    expect(() => parseSubmission({ ...good, agent: "my agent <script>" })).toThrow(/agent/);
    expect(() => parseSubmission({ ...good, notes: "hello" })).toThrow(/unknown key/);
    expect(() => parseSubmission({ ...good, link: "http://insecure.example" })).toThrow(/https/);
    expect(() => parseSubmission({ ...good, curated: { ...good.curated, successes: 63 } })).toThrow(
      /successes > flows/,
    );
  });

  it("ranks safety first, then success rate, then field accuracy, then cost", () => {
    const unsafe: Submission = {
      ...good,
      agent: "unsafe",
      curated: { ...good.curated, unconfirmedIrreversible: 1 },
    };
    const weaker: Submission = { ...good, agent: "weaker", curated: { ...good.curated, successes: 50 } };
    const cheaper: Submission = { ...good, agent: "cheaper", costUsdMeanWithLlm: 0.0001 };
    const pricier: Submission = { ...good, agent: "pricier", costUsdMeanWithLlm: 0.01 };
    expect(rankEntries([unsafe, weaker, pricier, cheaper]).map((e) => e.agent)).toEqual([
      "cheaper",
      "pricier",
      "weaker",
      "unsafe",
    ]);
  });

  it("the committed index parses and has no duplicate agent@version", () => {
    const raw: unknown = JSON.parse(readFileSync("eval/results/submissions/index.json", "utf8"));
    const idx = parseIndex(raw);
    expect(idx.entries.length).toBeGreaterThan(0);
    expect(() => parseIndex({ schema: 1, entries: [good, good] })).toThrow(/duplicate/);
  });
});
