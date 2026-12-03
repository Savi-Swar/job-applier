/** esbuild: bundle src/extension entries into extension/dist/. */
import { build } from "esbuild";
import { mkdirSync } from "node:fs";

mkdirSync("extension/dist", { recursive: true });
await build({
  entryPoints: {
    safety: "src/extension/safety-entry.ts",
    telemetry: "src/extension/telemetry-entry.ts",
    routing: "src/extension/routing-entry.ts",
    share: "src/extension/share-entry.ts",
  },
  bundle: true,
  format: "iife",
  target: ["chrome120"],
  outdir: "extension/dist",
  sourcemap: false,
  minify: true,
  legalComments: "none",
  logLevel: "info",
});
