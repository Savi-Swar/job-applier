/**
 * TelemetryService: the single writer of the telemetry queue, living in the
 * background service worker. Content scripts, the popup and Options talk to it
 * by message. It stamps `at`, `version` and `installId`; callers never send
 * those, so an install id cannot be forged or leaked by a page script.
 *
 * There is no upload. `export()` returns the events for the user's own download;
 * `clear()` deletes them. Opting out drops the queue.
 */
import { parseEvent, type TelemetryEvent } from "./events.js";
import { TelemetryQueue, type TelemetryStore } from "./queue.js";

/** The subset of chrome.storage.local the service needs. */
export interface KeyValueArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

interface Persisted {
  optIn: boolean;
  installId?: string;
  queue: TelemetryEvent[];
}

const KEY = "telemetry";

export class ChromeStore implements TelemetryStore {
  readonly #area: KeyValueArea;
  constructor(area: KeyValueArea) {
    this.#area = area;
  }
  async read(): Promise<Persisted> {
    const raw = (await this.#area.get(KEY))[KEY];
    if (typeof raw !== "object" || raw === null) return { optIn: false, queue: [] };
    const p = raw as Partial<Persisted>;
    return {
      optIn: p.optIn === true,
      queue: Array.isArray(p.queue) ? p.queue : [],
      ...(typeof p.installId === "string" ? { installId: p.installId } : {}),
    };
  }
  async write(p: Persisted): Promise<void> {
    await this.#area.set({ [KEY]: p });
  }
  async get(): Promise<{ optIn: boolean; queue: TelemetryEvent[] }> {
    const p = await this.read();
    return { optIn: p.optIn, queue: p.queue };
  }
  async set(state: { optIn: boolean; queue: TelemetryEvent[] }): Promise<void> {
    const p = await this.read();
    await this.write({ ...p, optIn: state.optIn, queue: state.queue });
  }
}

export type TelemetryMessage =
  | { type: "TELEMETRY_STATE" }
  | { type: "TELEMETRY_SET_OPTIN"; optIn: boolean }
  | { type: "TELEMETRY_RECORD"; event: Record<string, unknown> }
  | { type: "TELEMETRY_EXPORT" }
  | { type: "TELEMETRY_CLEAR" };

export interface TelemetryState {
  optIn: boolean;
  size: number;
  /** Present only when opted in; a fresh one is minted on each opt-in. */
  installId?: string;
}

export class TelemetryService {
  readonly #store: ChromeStore;
  readonly #queue: TelemetryQueue;
  readonly #version: string;
  readonly #uuid: () => string;

  constructor(area: KeyValueArea, version: string, uuid: () => string) {
    this.#store = new ChromeStore(area);
    this.#queue = new TelemetryQueue(this.#store);
    this.#version = version;
    this.#uuid = uuid;
  }

  async state(): Promise<TelemetryState> {
    const p = await this.#store.read();
    return {
      optIn: p.optIn,
      size: p.queue.length,
      ...(p.optIn && p.installId ? { installId: p.installId } : {}),
    };
  }

  /** Opting in mints a new random install id; opting out deletes it and the queue. */
  async setOptIn(optIn: boolean): Promise<TelemetryState> {
    const p = await this.#store.read();
    if (optIn)
      await this.#store.write({ optIn: true, installId: p.installId ?? this.#uuid(), queue: p.queue });
    else await this.#store.write({ optIn: false, queue: [] });
    return this.state();
  }

  /**
   * Record an event supplied without the base fields. Returns false when not
   * opted in or the event is malformed; it never throws, so a bad event from a
   * page cannot break the caller.
   */
  async record(partial: Record<string, unknown>): Promise<boolean> {
    const p = await this.#store.read();
    if (!p.optIn || !p.installId) return false;
    const rest = Object.fromEntries(
      Object.entries(partial).filter(([k]) => !["at", "version", "installId"].includes(k)),
    );
    return this.#queue.record({ ...rest, at: Date.now(), version: this.#version, installId: p.installId });
  }

  /** The events as they stand, for the user's own download. Does not clear. */
  async export(): Promise<{ exportedAt: number; version: string; events: TelemetryEvent[] }> {
    const p = await this.#store.read();
    return { exportedAt: Date.now(), version: this.#version, events: p.queue.map((e) => parseEvent(e)) };
  }

  async clear(): Promise<TelemetryState> {
    await this.#queue.drain();
    return this.state();
  }

  /** Message dispatcher for chrome.runtime.onMessage. Returns null for messages it does not own. */
  async handle(msg: unknown): Promise<unknown> {
    if (typeof msg !== "object" || msg === null) return null;
    const m = msg as Partial<TelemetryMessage> & { type?: unknown };
    switch (m.type) {
      case "TELEMETRY_STATE":
        return this.state();
      case "TELEMETRY_SET_OPTIN":
        return this.setOptIn((m as { optIn?: unknown }).optIn === true);
      case "TELEMETRY_RECORD": {
        const ev = (m as { event?: unknown }).event;
        const ok =
          typeof ev === "object" && ev !== null ? await this.record(ev as Record<string, unknown>) : false;
        return { ok };
      }
      case "TELEMETRY_EXPORT":
        return this.export();
      case "TELEMETRY_CLEAR":
        return this.clear();
      default:
        return null;
    }
  }
}

/** True for the message types the service owns; lets background.js route cheaply. */
export function isTelemetryMessage(msg: unknown): boolean {
  return (
    typeof msg === "object" &&
    msg !== null &&
    typeof (msg as { type?: unknown }).type === "string" &&
    (msg as { type: string }).type.startsWith("TELEMETRY_")
  );
}
