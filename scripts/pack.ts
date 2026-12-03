/**
 * Package the extension for each store, leaving out developer-only files.
 *
 *   pnpm store:pack                 -> store/dist/job-applier-<v>.zip          (Chrome Web Store; Edge Add-ons takes the same file)
 *   pnpm store:pack -- --firefox    -> store/dist/job-applier-<v>-firefox.zip  (addons.mozilla.org)
 *   pnpm store:pack -- --all        -> both
 *
 * Firefox differences, applied to a copy of extension/ in store/dist/firefox/:
 * - MV3 background is an event page (`background.scripts`), not a service
 *   worker, so the files background.js pulls in with importScripts() are
 *   listed before it instead (background.js skips importScripts when the
 *   function is absent).
 * - `browser_specific_settings.gecko` carries the add-on id, the minimum
 *   version that ships MV3 host permissions and chrome.scripting, and the
 *   data-collection declaration AMO requires.
 * - `options_ui` replaces `options_page`.
 * Everything else (chrome.* namespace, storage, alarms, identity, downloads,
 * notifications, scripting) is supported by Firefox as used here.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface Manifest {
  version: string;
  background: { service_worker?: string; scripts?: string[]; type?: string };
  options_page?: string;
  options_ui?: { page: string; open_in_tab: boolean };
  browser_specific_settings?: {
    gecko: {
      id: string;
      strict_min_version: string;
      data_collection_permissions: { required: string[]; optional: string[] };
    };
  };
  [key: string]: unknown;
}

const EXCLUDES = ["claude-bridge.js", ".DS_Store", "*/.DS_Store"];
const FIREFOX_ID = "job-applier@savi-swar.github.io";
const FIREFOX_MIN = "142.0"; // data_collection_permissions needs 140 desktop, 142 Android

const args = new Set(process.argv.slice(2));
const targets = args.has("--all") ? ["chrome", "firefox"] : args.has("--firefox") ? ["firefox"] : ["chrome"];

const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8")) as Manifest;
mkdirSync("store/dist", { recursive: true });

/** The scripts background.js imports, in order, read from its importScripts(...) call. */
function backgroundImports(): string[] {
  const src = readFileSync("extension/background.js", "utf8");
  const m = /importScripts\(([^)]*)\)/.exec(src);
  if (!m?.[1]) throw new Error("background.js: importScripts(...) call not found");
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1] ?? "");
}

export function firefoxManifest(base: Manifest): Manifest {
  const out: Manifest = structuredClone(base);
  const worker = out.background.service_worker;
  if (!worker) throw new Error("manifest: background.service_worker missing");
  out.background = { scripts: [...backgroundImports(), worker] };
  if (out.options_page) {
    out.options_ui = { page: out.options_page, open_in_tab: true };
    delete out.options_page;
  }
  out.browser_specific_settings = {
    gecko: {
      id: FIREFOX_ID,
      strict_min_version: FIREFOX_MIN,
      // Mozilla's data-collection consent model. Nothing is required: autofill
      // is local. Everything that leaves the browser is opt-in: the user's own
      // Gemini key sends profile text and page text to Google for drafts
      // (personallyIdentifyingInfo, websiteContent), and the usage statistics
      // toggle records counts (technicalAndInteraction). Owner confirms the
      // wording on the AMO form; see HANDOFF.md.
      data_collection_permissions: {
        required: ["none"],
        optional: ["personallyIdentifyingInfo", "websiteContent", "technicalAndInteraction"],
      },
    },
  };
  return out;
}

function zipDir(cwd: string, out: string): void {
  rmSync(out, { force: true });
  const ex = EXCLUDES.flatMap((e) => ["-x", e]);
  execFileSync("zip", ["-r", "-X", "-q", join(process.cwd(), out), ".", ...ex], { cwd, stdio: "inherit" });
  const kb = Math.round(statSync(out).size / 1024);
  console.log(`${out} (${String(kb)} kB)`);
}

for (const target of targets) {
  if (target === "chrome") {
    zipDir("extension", join("store", "dist", `job-applier-${manifest.version}.zip`));
  } else {
    const stage = join("store", "dist", "firefox");
    rmSync(stage, { recursive: true, force: true });
    cpSync("extension", stage, { recursive: true, filter: (p) => !p.endsWith("claude-bridge.js") });
    writeFileSync(join(stage, "manifest.json"), JSON.stringify(firefoxManifest(manifest), null, 2) + "\n");
    zipDir(stage, join("store", "dist", `job-applier-${manifest.version}-firefox.zip`));
  }
}
