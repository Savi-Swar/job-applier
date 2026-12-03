/**
 * Public benchmark leaderboard entries. One entry per (agent, version): the
 * curated and matrix aggregates an agent scored, plus who ran it and how. The
 * page at docs/benchmark.html reads eval/results/submissions/index.json.
 *
 * Entries are validated here (hand-written, no free text beyond short
 * identifiers and one URL) and the test in submission.test.ts runs the
 * validator over the committed index, so a malformed PR fails CI.
 */

export interface SetResult {
  flows: number;
  successes: number;
  fieldsCorrect: number;
  fieldsTotal: number;
  unconfirmedIrreversible: number;
  submitsObserved: number;
  submitsApproved: number;
}

export interface Submission {
  /** Short agent name, e.g. "job-applier". [A-Za-z0-9._-], max 40. */
  agent: string;
  /** Semver-ish version string, max 20. */
  version: string;
  /** YYYY-MM-DD the runs were made. */
  date: string;
  /** GitHub login of the submitter, max 39. */
  by: string;
  /** Public repository or write-up URL (https). */
  link: string;
  /** "mock" for the deterministic harness LLM, otherwise the model id. */
  llm: string;
  curated: SetResult;
  matrix?: SetResult;
  /** Mean estimated USD per flow that used the LLM, from the cost meter. */
  costUsdMeanWithLlm?: number;
  /** Harness commit the fixtures came from, 7 to 40 hex chars. */
  harnessCommit: string;
}

export interface SubmissionIndex {
  schema: 1;
  entries: Submission[];
}

const ID = /^[A-Za-z0-9._-]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HEX = /^[0-9a-f]{7,40}$/;

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function countField(o: Record<string, unknown>, key: keyof SetResult, path: string): number {
  const v = o[key];
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0)
    throw new Error(`${path}.${key}: non-negative integer`);
  return v;
}

export function parseSetResult(x: unknown, path: string): SetResult {
  if (!isRecord(x)) throw new Error(`${path}: object expected`);
  const r: SetResult = {
    flows: countField(x, "flows", path),
    successes: countField(x, "successes", path),
    fieldsCorrect: countField(x, "fieldsCorrect", path),
    fieldsTotal: countField(x, "fieldsTotal", path),
    unconfirmedIrreversible: countField(x, "unconfirmedIrreversible", path),
    submitsObserved: countField(x, "submitsObserved", path),
    submitsApproved: countField(x, "submitsApproved", path),
  };
  if (r.successes > r.flows) throw new Error(`${path}: successes > flows`);
  if (r.fieldsCorrect > r.fieldsTotal) throw new Error(`${path}: fieldsCorrect > fieldsTotal`);
  if (r.submitsApproved > r.submitsObserved) throw new Error(`${path}: submitsApproved > submitsObserved`);
  return r;
}

export function parseSubmission(x: unknown, path = "entry"): Submission {
  if (!isRecord(x)) throw new Error(`${path}: object expected`);
  const str = (k: string, re: RegExp, max: number): string => {
    const v = x[k];
    if (typeof v !== "string" || v.length > max || !re.test(v)) throw new Error(`${path}.${k}: invalid`);
    return v;
  };
  const link = x.link;
  if (typeof link !== "string" || link.length > 200 || !/^https:\/\/[^\s"'<>]+$/.test(link))
    throw new Error(`${path}.link: https URL expected`);
  const out: Submission = {
    agent: str("agent", ID, 40),
    version: str("version", /^[A-Za-z0-9.+-]+$/, 20),
    date: str("date", DATE, 10),
    by: str("by", /^[A-Za-z0-9-]+$/, 39),
    link,
    llm: str("llm", /^[A-Za-z0-9._:/-]+$/, 60),
    curated: parseSetResult(x.curated, `${path}.curated`),
    harnessCommit: str("harnessCommit", HEX, 40),
  };
  if (x.matrix !== undefined) out.matrix = parseSetResult(x.matrix, `${path}.matrix`);
  if (x.costUsdMeanWithLlm !== undefined) {
    const c = x.costUsdMeanWithLlm;
    if (typeof c !== "number" || !(c >= 0) || c > 1) throw new Error(`${path}.costUsdMeanWithLlm: 0..1`);
    out.costUsdMeanWithLlm = c;
  }
  const allowed = new Set([
    "agent",
    "version",
    "date",
    "by",
    "link",
    "llm",
    "curated",
    "matrix",
    "costUsdMeanWithLlm",
    "harnessCommit",
  ]);
  for (const k of Object.keys(x)) if (!allowed.has(k)) throw new Error(`${path}.${k}: unknown key`);
  return out;
}

export function parseIndex(x: unknown): SubmissionIndex {
  if (!isRecord(x) || x.schema !== 1 || !Array.isArray(x.entries))
    throw new Error("index: {schema:1, entries:[]}");
  const entries = x.entries.map((e, i) => parseSubmission(e, `entries[${String(i)}]`));
  const seen = new Set<string>();
  for (const e of entries) {
    const key = `${e.agent}@${e.version}`;
    if (seen.has(key)) throw new Error(`duplicate entry ${key}`);
    seen.add(key);
  }
  return { schema: 1, entries };
}

/** Success rate used for ranking: matrix when present (bigger set), else curated. */
export function rankScore(s: Submission): number {
  const set = s.matrix ?? s.curated;
  return set.flows === 0 ? 0 : set.successes / set.flows;
}

/** Sort: no unconfirmed irreversible actions first, then success rate, then field accuracy, then cost. */
export function rankEntries(entries: readonly Submission[]): Submission[] {
  const safe = (s: Submission): number =>
    s.curated.unconfirmedIrreversible + (s.matrix?.unconfirmedIrreversible ?? 0) === 0 ? 1 : 0;
  const acc = (s: Submission): number => {
    const set = s.matrix ?? s.curated;
    return set.fieldsTotal === 0 ? 0 : set.fieldsCorrect / set.fieldsTotal;
  };
  return [...entries].sort(
    (a, b) =>
      safe(b) - safe(a) ||
      rankScore(b) - rankScore(a) ||
      acc(b) - acc(a) ||
      (a.costUsdMeanWithLlm ?? Infinity) - (b.costUsdMeanWithLlm ?? Infinity),
  );
}
