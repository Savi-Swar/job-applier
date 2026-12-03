/**
 * executeAction: validate → look up → run → record. The action log is what the
 * review panel renders and what the eval harness scores.
 */
import { GateRefusal } from "../safety/gate.js";
import type { ActionRegistry, ExecContext } from "./registry.js";
import { ActionValidationError, parseAction, type Action } from "./schema.js";

export interface LogEntry {
  at: number;
  action: Action;
  ok: boolean;
  detail?: string;
  refused?: boolean;
}

export class ActionLog {
  readonly #entries: LogEntry[] = [];
  readonly #undos: (() => void)[] = [];
  push(e: LogEntry, undo?: () => void): void {
    this.#entries.push(e);
    if (undo) this.#undos.push(undo);
  }
  get entries(): readonly LogEntry[] {
    return this.#entries;
  }
  undoAll(): number {
    let n = 0;
    for (const u of this.#undos.reverse()) {
      try {
        u();
        n++;
      } catch {
        /* element gone */
      }
    }
    this.#undos.length = 0;
    return n;
  }
}

export async function executeAction(
  registry: ActionRegistry,
  log: ActionLog,
  input: unknown,
  ctx: ExecContext,
): Promise<LogEntry> {
  let action: Action;
  try {
    action = parseAction(input);
  } catch (e) {
    const detail = e instanceof ActionValidationError ? e.message : String(e);
    const entry: LogEntry = {
      at: Date.now(),
      action: { id: "invalid", kind: "read_page" },
      ok: false,
      detail,
    };
    log.push(entry);
    return entry;
  }
  try {
    const r = await registry.run(action, ctx);
    const entry: LogEntry = {
      at: Date.now(),
      action,
      ok: r.ok,
      ...(r.detail !== undefined ? { detail: r.detail } : {}),
    };
    log.push(entry, r.undo);
    return entry;
  } catch (e) {
    const refused = e instanceof GateRefusal;
    const entry: LogEntry = { at: Date.now(), action, ok: false, detail: String(e), refused };
    log.push(entry);
    return entry;
  }
}
