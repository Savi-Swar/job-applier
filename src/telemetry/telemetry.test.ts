import { describe, expect, it } from "vitest";
import { EventSchema, FORBIDDEN_KEYS, boardOf, parseEvent } from "./events.js";
import { MemoryStore, TelemetryQueue } from "./queue.js";

const base = { at: 1, version: "2.0.0", installId: "6f1a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b" };

describe("telemetry events", () => {
  it("maps hostnames to board labels and never leaks the host", () => {
    expect(boardOf("boards.greenhouse.io")).toBe("greenhouse");
    expect(boardOf("acme.wd5.myworkdayjobs.com")).toBe("workday");
    expect(boardOf("careers.acme-secret-startup.com")).toBe("other");
  });

  it("accepts well-formed events and rejects free text or extra keys", () => {
    expect(
      parseEvent({
        ...base,
        type: "fill_completed",
        board: "lever",
        filled: 3,
        ai: 1,
        skipped: 0,
        wallMs: 1200,
      }).type,
    ).toBe("fill_completed");
    expect(() =>
      parseEvent({
        ...base,
        type: "fill_completed",
        board: "lever",
        filled: 3,
        ai: 1,
        skipped: 0,
        wallMs: 1,
        url: "x",
      }),
    ).toThrow();
    expect(() =>
      parseEvent({
        ...base,
        type: "fill_completed",
        board: "careers.acme.com",
        filled: 3,
        ai: 1,
        skipped: 0,
        wallMs: 1,
      }),
    ).toThrow();
    expect(() =>
      parseEvent({ ...base, type: "error", errorClass: "fill", board: "other", message: "stack trace" }),
    ).toThrow();
  });

  it("no event variant has a field that could carry personal data", () => {
    for (const variant of EventSchema.options) {
      const keys = Object.keys(variant.shape);
      for (const k of keys) expect(FORBIDDEN_KEYS as readonly string[]).not.toContain(k);
    }
  });
});

describe("telemetry queue", () => {
  it("records nothing until opted in, drops the queue on opt-out", async () => {
    const q = new TelemetryQueue(new MemoryStore());
    const ev = { ...base, type: "review_opened", board: "ashby", entries: 12 };
    expect(await q.record(ev)).toBe(false);
    expect(await q.size()).toBe(0);
    await q.setOptIn(true);
    expect(await q.record(ev)).toBe(true);
    expect(await q.record({ ...ev, note: "free text" })).toBe(false);
    expect(await q.size()).toBe(1);
    await q.setOptIn(false);
    expect(await q.size()).toBe(0);
    expect(await q.isOptedIn()).toBe(false);
  });

  it("drain empties the queue and returns the batch", async () => {
    const q = new TelemetryQueue(new MemoryStore());
    await q.setOptIn(true);
    await q.record({ ...base, type: "gate_blocked", kind: "submit_form", reason: "synthetic_click" });
    const batch = await q.drain();
    expect(batch).toHaveLength(1);
    expect(await q.size()).toBe(0);
  });
});
