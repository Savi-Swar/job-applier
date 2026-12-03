/** Bundled into extension/dist/share.js for popup.html: shareable weekly summary. */
import { summarize, summaryCardSvg, summaryText, money } from "../share/summary.js";

const g = globalThis as typeof globalThis & { __japShare?: unknown };
g.__japShare ??= Object.freeze({ summarize, summaryText, summaryCardSvg, money });
