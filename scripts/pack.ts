/** Zip extension/ for the Chrome Web Store, leaving out developer-only files. */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8")) as { version: string };
mkdirSync("store/dist", { recursive: true });
const out = join("store", "dist", `job-applier-${manifest.version}.zip`);
// -x excludes: the local Claude CLI bridge (Node script, not extension code) and OS junk.
execFileSync(
  "zip",
  ["-r", "-X", "-q", join("..", out), ".", "-x", "claude-bridge.js", "-x", ".DS_Store", "-x", "*/.DS_Store"],
  {
    cwd: "extension",
    stdio: "inherit",
  },
);
const kb = Math.round(statSync(out).size / 1024);
console.log(`${out} (${String(kb)} kB)`);
