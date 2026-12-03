/**
 * Bundled by esbuild into extension/dist/safety.js and loaded as a content
 * script before content.js. Exposes the safety runtime and the typed action
 * layer on window so the legacy engine can call them. All content scripts of
 * one extension share a world.
 */
import { createSafetyRuntime, type SafetyRuntime } from "../safety/submit.js";
import { UndoStack } from "../safety/undo.js";
import { CostMeter } from "../eval/cost.js";
import { boardOf } from "../telemetry/board.js";
import { registerDomExecutors, type FileResolver } from "../tools/dom.js";
import { registerWidgetExecutors } from "../tools/widgets.js";
import { ActionLog, executeAction, type LogEntry } from "../tools/executor.js";
import { ActionRegistry } from "../tools/registry.js";

export interface ActionsApi {
  /** Validate and run one action. Never throws; the entry says what happened. */
  execute(input: unknown): Promise<LogEntry>;
  undoAll(): number;
  readonly log: ActionLog;
  /** The engine supplies how attach_file ids become File objects. */
  setFileResolver(fn: FileResolver): void;
  nextId(): string;
}

declare global {
  interface Window {
    __japSafety?: SafetyRuntime & {
      UndoStack: typeof UndoStack;
      costMeter: CostMeter;
      boardOf: typeof boardOf;
      actions: ActionsApi;
    };
  }
}

if (!window.__japSafety) {
  const rt = createSafetyRuntime(document);
  let resolver: FileResolver = () => Promise.resolve(null);
  const registry = new ActionRegistry(rt.gate);
  registerDomExecutors(registry, (id) => resolver(id));
  registerWidgetExecutors(registry);
  const log = new ActionLog();
  let seq = 0;
  const actions: ActionsApi = {
    execute: (input) => executeAction(registry, log, input, { document }),
    undoAll: () => log.undoAll(),
    log,
    setFileResolver: (fn) => {
      resolver = fn;
    },
    nextId: () => `a${String(++seq)}`,
  };
  window.__japSafety = Object.freeze({ ...rt, UndoStack, costMeter: new CostMeter(), boardOf, actions });
}
