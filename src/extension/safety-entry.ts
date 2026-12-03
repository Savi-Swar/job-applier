/**
 * Bundled by esbuild into extension/dist/safety.js and loaded as a content
 * script before content.js. Exposes the safety runtime on window so the legacy
 * engine can call it. All content scripts of one extension share a world.
 */
import { createSafetyRuntime, type SafetyRuntime } from "../safety/submit.js";
import { UndoStack } from "../safety/undo.js";
import { CostMeter } from "../eval/cost.js";
import { boardOf } from "../telemetry/board.js";

declare global {
  interface Window {
    __japSafety?: SafetyRuntime & {
      UndoStack: typeof UndoStack;
      costMeter: CostMeter;
      boardOf: typeof boardOf;
    };
  }
}

if (!window.__japSafety) {
  const rt = createSafetyRuntime(document);
  window.__japSafety = Object.freeze({ ...rt, UndoStack, costMeter: new CostMeter(), boardOf });
}
