import { describe, expect, it } from "vitest";
import { summarize, summaryCardSvg, summaryText } from "./summary.js";

const NOW = Date.parse("2026-12-03T18:00:00Z");
const d = (daysAgo: number): number => NOW - daysAgo * 86_400_000;

const tracker = {
  "https://boards.greenhouse.io/acme/jobs/1": {
    url: "https://boards.greenhouse.io/acme/jobs/1",
    company: "Acme",
    status: "applied",
    appliedAt: d(1),
  },
  "https://jobs.lever.co/beta/2": {
    url: "https://jobs.lever.co/beta/2",
    company: "Beta Labs",
    status: "applied",
    appliedAt: d(1),
  },
  "https://x.myworkdayjobs.com/3": {
    url: "https://x.myworkdayjobs.com/3",
    company: "Gamma",
    status: "applied",
    appliedAt: d(3),
  },
  "https://old.example/4": {
    url: "https://old.example/4",
    company: "Old Co",
    status: "applied",
    appliedAt: d(20),
  },
  "https://jobs.ashbyhq.com/5": {
    url: "https://jobs.ashbyhq.com/5",
    company: "Delta",
    status: "saved",
    addedAt: d(2),
  },
};
const ledger = [
  { at: d(1), usd: 0.0007 },
  { at: d(3), usd: 0.0015 },
  { at: d(30), usd: 5 },
];

describe("shareable summary", () => {
  it("counts applications, boards, active days and AI spend inside the window only", () => {
    const s = summarize(tracker, ledger, { now: NOW });
    expect(s).toMatchObject({ days: 7, applied: 3, saved: 1, activeDays: 2, aiCalls: 2 });
    expect(s.boards.sort()).toEqual(["greenhouse", "lever", "workday"]);
    expect(s.aiUsd).toBeCloseTo(0.0022, 6);
    expect(s.companies).toEqual(["Acme", "Beta Labs", "Gamma"]);
  });

  it("text names no employer unless asked, and never a URL", () => {
    const s = summarize(tracker, ledger, { now: NOW });
    const t = summaryText(s);
    expect(t).toContain("3 roles across 3 job-board systems on 2 days");
    expect(t).toContain("0.22¢");
    for (const name of ["Acme", "Beta", "Gamma", "greenhouse.io", "lever.co"]) expect(t).not.toContain(name);
    expect(summaryText(s, true)).toContain("Acme, Beta Labs, Gamma");
  });

  it("handles an empty week and renders a card with counts only", () => {
    const s = summarize({}, [], { now: NOW });
    expect(summaryText(s)).toContain("0 applications");
    const svg = summaryCardSvg(summarize(tracker, ledger, { now: NOW }));
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain(">3<");
    expect(svg).not.toContain("Acme");
    expect(() => summaryCardSvg({ ...s, companies: ['<script>"x"'] })).not.toThrow();
  });
});
