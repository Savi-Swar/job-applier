/**
 * Service-worker entry: exposes cost-aware model routing to the legacy
 * background.js through importScripts, the same way telemetry-entry does.
 */
import { LONG_PROMPT_CHARS, MODELS, MODEL_PRICES, estimateUsd, orderModels } from "../llm/routing.js";

declare global {
  var __japRouting: Readonly<{
    orderModels: typeof orderModels;
    estimateUsd: typeof estimateUsd;
    MODELS: typeof MODELS;
    MODEL_PRICES: typeof MODEL_PRICES;
    LONG_PROMPT_CHARS: number;
  }>;
}

globalThis.__japRouting = Object.freeze({
  orderModels,
  estimateUsd,
  MODELS,
  MODEL_PRICES,
  LONG_PROMPT_CHARS,
});
