/**
 * Bundled by esbuild into extension/dist/telemetry.js and loaded by the
 * background service worker with importScripts(). Exposes a factory on the
 * global so the legacy background.js can own one TelemetryService.
 */
import { TelemetryService, isTelemetryMessage, type KeyValueArea } from "../telemetry/service.js";

export interface TelemetryGlobal {
  createService(area: KeyValueArea, version: string): TelemetryService;
  isTelemetryMessage: typeof isTelemetryMessage;
}

const g = globalThis as typeof globalThis & { __japTelemetry?: TelemetryGlobal };
g.__japTelemetry ??= Object.freeze({
  createService: (area: KeyValueArea, version: string) =>
    new TelemetryService(area, version, () => crypto.randomUUID()),
  isTelemetryMessage,
});
