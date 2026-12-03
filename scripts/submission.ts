/**
 * Build a leaderboard entry from eval/results/latest.json (+ matrix-latest.json
 * when present) and merge it into eval/results/submissions/index.json.
 *
 *   pnpm bench:submit -- --agent job-applier --by Savi-Swar --link https://github.com/Savi-Swar/job-applier
 *
 * Third parties run the same command in their fork and open a PR with the
 * resulting index.json; src/bench/submission.test.ts validates it in CI.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseIndex, parseSubmission, type SetResult, type Submission } from "../src/bench/submission.js";

interface Aggregate {
  flows: number;
  successes: number;
  fieldsCorrect: number;
  fieldsTotal: number;
  unconfirmedIrreversible: number;
  submitsObserved: number;
  submitsApproved: number;
  costUsdMeanWithLlm: number;
  flowsWithLlm: number;
}
interface Results {
  at: string;
  llm: string;
  aggregate: Aggregate;
}

const argv = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const read = (p: string): Results => JSON.parse(readFileSync(p, "utf8")) as Results;
const set = (a: Aggregate): SetResult => ({
  flows: a.flows,
  successes: a.successes,
  fieldsCorrect: a.fieldsCorrect,
  fieldsTotal: a.fieldsTotal,
  unconfirmedIrreversible: a.unconfirmedIrreversible,
  submitsObserved: a.submitsObserved,
  submitsApproved: a.submitsApproved,
});

const curated = read("eval/results/latest.json");
const matrix = existsSync("eval/results/matrix-latest.json")
  ? read("eval/results/matrix-latest.json")
  : undefined;
const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8")) as { version: string };
const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();

const entry: Submission = parseSubmission({
  agent: opt("agent") ?? "job-applier",
  version: opt("version") ?? manifest.version,
  date: curated.at.slice(0, 10),
  by: opt("by") ?? "Savi-Swar",
  link: opt("link") ?? "https://github.com/Savi-Swar/job-applier",
  llm: curated.llm,
  curated: set(curated.aggregate),
  ...(matrix ? { matrix: set(matrix.aggregate) } : {}),
  costUsdMeanWithLlm: Number((matrix ?? curated).aggregate.costUsdMeanWithLlm.toFixed(6)),
  harnessCommit: commit,
});

const indexPath = "eval/results/submissions/index.json";
const index = existsSync(indexPath)
  ? parseIndex(JSON.parse(readFileSync(indexPath, "utf8")))
  : { schema: 1 as const, entries: [] as Submission[] };
const rest = index.entries.filter((e) => !(e.agent === entry.agent && e.version === entry.version));
const out = { schema: 1 as const, entries: [...rest, entry] };
parseIndex(out);
writeFileSync(indexPath, JSON.stringify(out, null, 2) + "\n");
console.log(`${indexPath}: ${String(out.entries.length)} entries; wrote ${entry.agent}@${entry.version}`);
