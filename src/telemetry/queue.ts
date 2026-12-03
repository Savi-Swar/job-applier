/**
 * Local-first telemetry queue. Nothing is recorded unless opted in; opting out
 * drops the queue. There is no upload endpoint this quarter (DESIGN.md section 6):
 * `drain()` hands the batch to whatever sender is configured, which today is
 * only the user-facing "Export my telemetry" button.
 */
import { parseEvent, type TelemetryEvent } from "./events.js";

export interface TelemetryStore {
  get(): Promise<{ optIn: boolean; queue: TelemetryEvent[] }>;
  set(state: { optIn: boolean; queue: TelemetryEvent[] }): Promise<void>;
}

export class MemoryStore implements TelemetryStore {
  state = { optIn: false, queue: [] as TelemetryEvent[] };
  get(): Promise<{ optIn: boolean; queue: TelemetryEvent[] }> {
    return Promise.resolve({ optIn: this.state.optIn, queue: [...this.state.queue] });
  }
  set(state: { optIn: boolean; queue: TelemetryEvent[] }): Promise<void> {
    this.state = { optIn: state.optIn, queue: [...state.queue] };
    return Promise.resolve();
  }
}

export const MAX_QUEUE = 2_000;

export class TelemetryQueue {
  readonly #store: TelemetryStore;
  constructor(store: TelemetryStore) {
    this.#store = store;
  }

  async setOptIn(optIn: boolean): Promise<void> {
    const s = await this.#store.get();
    await this.#store.set({ optIn, queue: optIn ? s.queue : [] });
  }

  async isOptedIn(): Promise<boolean> {
    return (await this.#store.get()).optIn;
  }

  /** Validate and enqueue. Returns false when not opted in or the event is invalid. */
  async record(input: unknown): Promise<boolean> {
    const s = await this.#store.get();
    if (!s.optIn) return false;
    let ev: TelemetryEvent;
    try {
      ev = parseEvent(input);
    } catch {
      return false;
    }
    const queue = [...s.queue, ev].slice(-MAX_QUEUE);
    await this.#store.set({ optIn: true, queue });
    return true;
  }

  async drain(): Promise<TelemetryEvent[]> {
    const s = await this.#store.get();
    await this.#store.set({ optIn: s.optIn, queue: [] });
    return s.queue;
  }

  async size(): Promise<number> {
    return (await this.#store.get()).queue.length;
  }
}
