import { describe, expect, it } from "vitest";
import { TelemetryService, isTelemetryMessage, type KeyValueArea } from "./service.js";

function fakeArea(): KeyValueArea & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return {
    data,
    get: (key) => Promise.resolve(key in data ? { [key]: data[key] } : {}),
    set: (items) => {
      Object.assign(data, items);
      return Promise.resolve();
    },
  };
}

const UUID = "6f1a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const fill = { type: "fill_completed", board: "lever", filled: 3, ai: 1, skipped: 0, wallMs: 1200 };

describe("TelemetryService", () => {
  it("is off by default and records nothing", async () => {
    const svc = new TelemetryService(fakeArea(), "2.1.0", () => UUID);
    expect(await svc.state()).toEqual({ optIn: false, size: 0 });
    expect(await svc.record(fill)).toBe(false);
    expect((await svc.export()).events).toEqual([]);
  });

  it("opt-in mints an install id, stamps base fields, opt-out deletes everything", async () => {
    const area = fakeArea();
    const svc = new TelemetryService(area, "2.1.0", () => UUID);
    expect(await svc.setOptIn(true)).toEqual({ optIn: true, size: 0, installId: UUID });
    expect(await svc.record(fill)).toBe(true);
    const ev = (await svc.export()).events[0];
    expect(ev).toMatchObject({ ...fill, version: "2.1.0", installId: UUID });
    expect(typeof ev?.at).toBe("number");
    expect(await svc.setOptIn(false)).toEqual({ optIn: false, size: 0 });
    expect(area.data).toEqual({ telemetry: { optIn: false, queue: [] } });
  });

  it("callers cannot forge the install id or version, and free text is dropped", async () => {
    const svc = new TelemetryService(fakeArea(), "2.1.0", () => UUID);
    await svc.setOptIn(true);
    expect(
      await svc.record({ ...fill, installId: "11111111-1111-4111-8111-111111111111", version: "9.9.9" }),
    ).toBe(true);
    const ev = (await svc.export()).events[0];
    expect(ev?.installId).toBe(UUID);
    expect(ev?.version).toBe("2.1.0");
    expect(await svc.record({ ...fill, url: "https://acme.com/jobs/1" })).toBe(false);
    expect(await svc.record({ type: "error", errorClass: "fill", board: "careers.acme.com" })).toBe(false);
    expect(await svc.state()).toMatchObject({ size: 1 });
  });

  it("dispatches messages and ignores the ones it does not own", async () => {
    const svc = new TelemetryService(fakeArea(), "2.1.0", () => UUID);
    expect(await svc.handle({ type: "LLM_DRAFT" })).toBeNull();
    expect(isTelemetryMessage({ type: "TELEMETRY_STATE" })).toBe(true);
    expect(isTelemetryMessage({ type: "PING" })).toBe(false);
    expect(await svc.handle({ type: "TELEMETRY_SET_OPTIN", optIn: true })).toMatchObject({ optIn: true });
    expect(await svc.handle({ type: "TELEMETRY_RECORD", event: fill })).toEqual({ ok: true });
    expect(await svc.handle({ type: "TELEMETRY_RECORD", event: "garbage" })).toEqual({ ok: false });
    expect(await svc.handle({ type: "TELEMETRY_EXPORT" })).toMatchObject({ version: "2.1.0" });
    expect(await svc.handle({ type: "TELEMETRY_CLEAR" })).toEqual({ optIn: true, size: 0, installId: UUID });
  });
});
