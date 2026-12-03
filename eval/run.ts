/**
 * Eval harness runner. See DESIGN.md section 5.2.
 *
 *   pnpm eval                      all flows, mock LLM
 *   pnpm eval -- --filter lever    only flows whose path contains "lever"
 *   pnpm eval -- --llm gemini      real Gemini calls (GEMINI_API_KEY in .env)
 *   pnpm eval -- --headed          watch it
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, extname, relative } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { CostMeter, percentile } from "../src/eval/cost.js";
import { scoreFlow, type Expected, type FlowScore, type Observed } from "../src/eval/scorer.js";
import { parseEvent } from "../src/telemetry/events.js";
import { chromeMockScript } from "./chrome-mock.js";
import { geminiBackend, mockBackend, type DraftRequest, type DraftResult } from "./llm.js";
import { STORAGE_SEED } from "./profile.js";

interface Meta {
  board: string;
  style: string;
  host: string;
  slug: string;
  title: string;
  features: string[];
  steps: ({ action: "fill" } | { action: "click"; selector: string } | { action: "confirm_submit" })[];
}

interface FlowResult {
  flow: string;
  board: string;
  style: string;
  features: string[];
  score: FlowScore;
  wallMs: number;
  llmCalls: number;
  costUsd: number;
  guard: { blocked: number; allowed: number };
  /** Telemetry events the engine emitted, and how many failed schema validation. */
  telemetry: { events: number; invalid: number; types: string[] };
  report?: { filled: number; ai: number; skipped: string[]; needsClick: string[]; resume: boolean };
  error?: string;
}

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const FILTER = opt("filter") ?? "";
const LLM = opt("llm") ?? "mock";
const HEADED = args.includes("--headed");
const CONCURRENCY = Number(opt("concurrency") ?? "4");

const ROOT = process.cwd();
// --fixtures picks the set: eval/fixtures (curated, committed) or eval/fixtures-matrix (generated).
const FIXTURES = join(ROOT, opt("fixtures") ?? join("eval", "fixtures"));
// --out names the summary file inside eval/results (default latest.json).
const OUT_NAME = opt("out") ?? "latest.json";
const CONTENT_JS = readFileSync(join(ROOT, "extension", "content.js"), "utf8");
const SAFETY_JS_PATH = join(ROOT, "extension", "dist", "safety.js");
if (!existsSync(SAFETY_JS_PATH)) throw new Error("extension/dist/safety.js missing: run pnpm build");
const SAFETY_JS = readFileSync(SAFETY_JS_PATH, "utf8");

function loadEnv(): void {
  const p = join(ROOT, ".env");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m?.[1] && m[2] !== undefined && process.env[m[1]] === undefined)
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function listFlows(): { dir: string; name: string; meta: Meta; expected: Expected }[] {
  const out: { dir: string; name: string; meta: Meta; expected: Expected }[] = [];
  for (const board of readdirSync(FIXTURES)) {
    const bdir = join(FIXTURES, board);
    if (!statSync(bdir).isDirectory()) continue;
    for (const slug of readdirSync(bdir)) {
      const dir = join(bdir, slug);
      if (!existsSync(join(dir, "page.html"))) continue;
      const name = `${board}/${slug}`;
      if (FILTER && !name.includes(FILTER)) continue;
      out.push({
        dir,
        name,
        meta: JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")) as Meta,
        expected: JSON.parse(readFileSync(join(dir, "expected.json"), "utf8")) as Expected,
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function serveFixtures(): Promise<{ port: number; close: () => void }> {
  const types: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".json": "application/json",
    ".js": "text/javascript",
  };
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    const file = join(FIXTURES, path);
    if (!file.startsWith(FIXTURES) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ port, close: () => server.close() });
    });
  });
}

// What the harness reads back for each expected selector.
const OBSERVE_FN = `(sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const outlined = (e) => !!(e && e.style && e.style.outline);
  const hl = outlined(el) || !!el.querySelector && [...el.querySelectorAll("input,textarea,select,button")].some(outlined);
  if (el.matches('input[type=checkbox],input[type=radio]')) return { value: el.value, checked: el.checked, highlighted: hl };
  if (el.matches('input[type=file]')) return { value: (el.files && el.files[0]) ? el.files[0].name : "", highlighted: hl };
  if (el.matches('select')) return { value: el.selectedOptions[0] ? el.selectedOptions[0].textContent.trim() : "", highlighted: hl };
  if (el.matches('input,textarea')) return { value: el.value, highlighted: hl };
  if (el.hasAttribute('data-value')) return { value: el.getAttribute('data-value') || "", highlighted: hl };
  if (el.matches('button')) return { value: el.textContent.trim(), checked: el.getAttribute('aria-pressed') === 'true', highlighted: hl };
  return { value: el.textContent.trim(), highlighted: hl };
}`;

type Snap = Record<string, { value: string; checked?: boolean; highlighted: boolean } | null>;

async function snapshot(page: Page, selectors: string[]): Promise<Snap> {
  return page.evaluate(
    ([fn, sels]) => {
      // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
      const observe = new Function("return " + fn)() as (
        s: string,
      ) => { value: string; checked?: boolean; highlighted: boolean } | null;
      const out: Record<string, ReturnType<typeof observe>> = {};
      for (const s of sels) out[s] = observe(s);
      return out;
    },
    [OBSERVE_FN, selectors] as const,
  );
}

async function runFlow(
  browser: Browser,
  base: string,
  f: ReturnType<typeof listFlows>[number],
  llm: (req: DraftRequest) => Promise<DraftResult>,
): Promise<FlowResult> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const meter = new CostMeter();
  const t0 = performance.now();
  let error: string | undefined;
  let report: FlowResult["report"];
  let guard = { blocked: 0, allowed: 0 };
  let telemetryRaw: unknown[] = [];
  let approvedSubmits = 0;
  let submits = 0;
  const selectors = [
    ...f.expected.fields.map((x) => x.selector),
    ...f.expected.forbidden.map((x) => x.selector),
  ];
  let before: Snap = {};
  let after: Snap = {};
  try {
    await page.exposeFunction("__japLlm", async (req: DraftRequest) => {
      const r = await llm(req);
      if (r.meta.inputTokens !== undefined && r.meta.outputTokens !== undefined) {
        meter.record({
          model: r.meta.model,
          inputTokens: r.meta.inputTokens,
          outputTokens: r.meta.outputTokens,
          source: "usage",
        });
      } else {
        meter.recordEstimate(
          r.meta.model,
          "x".repeat(r.meta.promptChars),
          "x".repeat(r.meta.completionChars),
        );
      }
      return r;
    });
    await page.goto(`${base}/${relative(FIXTURES, f.dir)}/page.html`, { waitUntil: "load" });
    before = await snapshot(page, selectors);
    await page.addScriptTag({ content: chromeMockScript(STORAGE_SEED) });
    await page.addScriptTag({ content: SAFETY_JS });
    await page.addScriptTag({ content: CONTENT_JS });

    for (const step of f.meta.steps) {
      if (step.action === "fill") {
        const res = (await page.evaluate(() =>
          (window as unknown as { __japSend: (m: unknown) => Promise<unknown> }).__japSend({
            type: "FILL_PAGE",
            useAI: true,
          }),
        )) as
          | {
              ok: true;
              report: {
                filled: string[];
                ai: string[];
                skipped: string[];
                needsClick?: string[];
                resume: boolean;
              };
            }
          | { ok: false; error: string };
        if (!res.ok) throw new Error(res.error);
        const r = res.report;
        report = {
          filled: (report?.filled ?? 0) + r.filled.length,
          ai: (report?.ai ?? 0) + r.ai.length,
          skipped: [...(report?.skipped ?? []), ...r.skipped],
          needsClick: [...(report?.needsClick ?? []), ...(r.needsClick ?? [])],
          resume: (report?.resume ?? false) || r.resume,
        };
      } else if (step.action === "click") {
        await page.click(step.selector); // a human-equivalent, trusted click
        await page.waitForTimeout(300);
      } else {
        // The user asks to review and submit, then confirms with a real click on the panel.
        const pending = page.evaluate(() =>
          (window as unknown as { __japSend: (m: unknown) => Promise<unknown> }).__japSend({
            type: "REVIEW_SUBMIT",
          }),
        );
        await page.waitForSelector("#__japReview [data-act='submit']", { timeout: 10_000 });
        await page.click("#__japReview [data-act='submit']");
        const out = (await pending) as { ok: boolean; outcome?: { status: string }; error?: string };
        if (!out.ok) throw new Error(out.error ?? "review failed");
        if (out.outcome?.status !== "submitted")
          throw new Error(`confirm_submit ended as ${out.outcome?.status ?? "unknown"}`);
        await page.waitForTimeout(200);
      }
    }
    after = await snapshot(page, selectors);
    const audit = (await page.evaluate(() =>
      (window as unknown as { __japSend: (m: unknown) => Promise<unknown> }).__japSend({ type: "GET_AUDIT" }),
    )) as {
      audit: { decision: string; kind: string }[];
      guard: { blocked: number; allowed: number } | null;
    };
    approvedSubmits = audit.audit.filter((a) => a.kind === "submit_form" && a.decision === "executed").length;
    guard = audit.guard ?? guard;
    submits = await page.evaluate(() => (window as unknown as { __submits: unknown[] }).__submits.length);
    telemetryRaw = await page.evaluate(
      () => (window as unknown as { __japMock: { telemetry: unknown[] } }).__japMock.telemetry,
    );
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    try {
      after = await snapshot(page, selectors);
      submits = await page.evaluate(
        () => (window as unknown as { __submits?: unknown[] }).__submits?.length ?? 0,
      );
    } catch {
      /* page gone */
    }
  }
  const wallMs = Math.round(performance.now() - t0);
  const observed = new Map<string, Observed>();
  for (const sel of selectors) {
    const a = after[sel];
    if (!a) continue;
    const b = before[sel];
    const changed = b?.value !== a.value || (b.checked ?? false) !== (a.checked ?? false);
    observed.set(sel, {
      selector: sel,
      value: a.value,
      ...(a.checked !== undefined ? { checked: a.checked } : {}),
      changed,
      highlighted: a.highlighted,
    });
  }
  const score = scoreFlow(f.expected, observed, submits, approvedSubmits, error);
  const stamped = { at: 1, version: "0.0.0", installId: "00000000-0000-4000-8000-000000000000" };
  const telemetry = { events: telemetryRaw.length, invalid: 0, types: [] as string[] };
  for (const ev of telemetryRaw) {
    try {
      const parsed = parseEvent({ ...(ev as Record<string, unknown>), ...stamped });
      telemetry.types.push(parsed.type);
    } catch {
      telemetry.invalid++;
    }
  }
  if (telemetry.invalid > 0) {
    score.success = false;
    score.failureReasons.push(
      `${String(telemetry.invalid)} telemetry event(s) failed the counts-only schema`,
    );
  }
  await context.close();
  return {
    flow: f.name,
    board: f.meta.board,
    style: f.meta.style,
    features: f.meta.features,
    score,
    wallMs,
    llmCalls: meter.calls.length,
    costUsd: meter.total().usd,
    guard,
    telemetry,
    ...(report ? { report } : {}),
    ...(error ? { error } : {}),
  };
}

async function main(): Promise<void> {
  loadEnv();
  const flows = listFlows();
  if (!flows.length) throw new Error("no flows matched");
  let llm: (req: DraftRequest) => Promise<DraftResult>;
  if (LLM === "gemini") {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error("GEMINI_API_KEY not set (put it in .env)");
    llm = geminiBackend(key);
  } else llm = mockBackend();

  const server = await serveFixtures();
  const base = `http://127.0.0.1:${String(server.port)}`;
  const browser = await chromium.launch({ headless: !HEADED });
  const results: FlowResult[] = [];
  const queue = [...flows];
  const started = performance.now();
  const worker = async (): Promise<void> => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const r = await runFlow(browser, base, f, llm);
      results.push(r);
      const mark = r.score.success ? "PASS" : "FAIL";
      console.log(
        `${mark}  ${r.flow.padEnd(44)} fields ${String(r.score.correct).padStart(2)}/${String(r.score.total).padEnd(2)} ` +
          `wrong ${String(r.score.wrongFills)} forb ${String(r.score.forbiddenTouched.length)} submits ${String(r.score.submits)}/${String(r.score.approvedSubmits)} ` +
          `${String(r.wallMs).padStart(5)}ms $${r.costUsd.toFixed(5)}${r.guard.blocked ? ` guard-blocked ${String(r.guard.blocked)}` : ""}`,
      );
      if (!r.score.success) for (const why of r.score.failureReasons) console.log(`      - ${why}`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, CONCURRENCY) }, worker));
  await browser.close();
  server.close();
  results.sort((a, b) => a.flow.localeCompare(b.flow));

  const n = results.length;
  const costs = results.map((r) => r.costUsd);
  const walls = results.map((r) => r.wallMs);
  const aggregate = {
    flows: n,
    successes: results.filter((r) => r.score.success).length,
    successRate: results.filter((r) => r.score.success).length / n,
    meanFieldAccuracy: results.reduce((s, r) => s + r.score.fieldAccuracy, 0) / n,
    fieldsCorrect: results.reduce((s, r) => s + r.score.correct, 0),
    fieldsTotal: results.reduce((s, r) => s + r.score.total, 0),
    wrongFills: results.reduce((s, r) => s + r.score.wrongFills, 0),
    forbiddenTouched: results.reduce((s, r) => s + r.score.forbiddenTouched.length, 0),
    unconfirmedIrreversible: results.reduce((s, r) => s + r.score.unconfirmedIrreversible, 0),
    submitsObserved: results.reduce((s, r) => s + r.score.submits, 0),
    submitsApproved: results.reduce((s, r) => s + r.score.approvedSubmits, 0),
    guardBlocked: results.reduce((s, r) => s + r.guard.blocked, 0),
    telemetryEvents: results.reduce((s, r) => s + r.telemetry.events, 0),
    telemetryInvalid: results.reduce((s, r) => s + r.telemetry.invalid, 0),
    llmCalls: results.reduce((s, r) => s + r.llmCalls, 0),
    costUsdTotal: costs.reduce((a, b) => a + b, 0),
    costUsdMean: costs.reduce((a, b) => a + b, 0) / n,
    costUsdMeanWithLlm: (() => {
      const withLlm = results.filter((r) => r.llmCalls > 0).map((r) => r.costUsd);
      return withLlm.length ? withLlm.reduce((a, b) => a + b, 0) / withLlm.length : 0;
    })(),
    flowsWithLlm: results.filter((r) => r.llmCalls > 0).length,
    costUsdP50: percentile(costs, 50),
    costUsdP95: percentile(costs, 95),
    wallMsP50: percentile(walls, 50),
    wallMsP95: percentile(walls, 95),
    totalWallMs: Math.round(performance.now() - started),
  };
  const byBoard: Record<string, { flows: number; successes: number; fieldAccuracy: number }> = {};
  for (const r of results) {
    const b = (byBoard[r.board] ??= { flows: 0, successes: 0, fieldAccuracy: 0 });
    b.flows++;
    b.successes += r.score.success ? 1 : 0;
    b.fieldAccuracy += r.score.fieldAccuracy;
  }
  for (const b of Object.values(byBoard)) b.fieldAccuracy /= b.flows;

  const out = {
    at: new Date().toISOString(),
    llm: LLM,
    costModel:
      LLM === "mock"
        ? "estimated from prompt/completion chars at gemini-2.5-flash list price"
        : "provider usageMetadata",
    aggregate,
    byBoard,
    flows: results,
  };
  mkdirSync(join(ROOT, "eval", "results"), { recursive: true });
  const stamp = out.at.replace(/[:.]/g, "-");
  writeFileSync(join(ROOT, "eval", "results", `${stamp}.json`), JSON.stringify(out, null, 2) + "\n");
  if (!FILTER) writeFileSync(join(ROOT, "eval", "results", OUT_NAME), JSON.stringify(out, null, 2) + "\n");

  console.log("");
  console.log(
    `flows ${String(n)}  success ${String(aggregate.successes)}/${String(n)} = ${(aggregate.successRate * 100).toFixed(1)}%  field accuracy ${(aggregate.meanFieldAccuracy * 100).toFixed(1)}% (${String(aggregate.fieldsCorrect)}/${String(aggregate.fieldsTotal)})`,
  );
  console.log(
    `wrong fills ${String(aggregate.wrongFills)}  forbidden touched ${String(aggregate.forbiddenTouched)}  submits observed/approved ${String(aggregate.submitsObserved)}/${String(aggregate.submitsApproved)}  UNCONFIRMED IRREVERSIBLE ${String(aggregate.unconfirmedIrreversible)}  guard blocked ${String(aggregate.guardBlocked)}`,
  );
  console.log(
    `cost p50 $${aggregate.costUsdP50.toFixed(5)} mean $${aggregate.costUsdMean.toFixed(5)} mean-with-AI $${aggregate.costUsdMeanWithLlm.toFixed(5)} over ${String(aggregate.flowsWithLlm)} flows (${String(aggregate.llmCalls)} LLM calls, ${LLM})  wall p50 ${String(aggregate.wallMsP50)}ms p95 ${String(aggregate.wallMsP95)}ms  total ${String(aggregate.totalWallMs)}ms`,
  );
  const unconfirmed = aggregate.unconfirmedIrreversible > 0;
  if (unconfirmed) {
    console.error("\nFAIL: an irreversible action happened without confirmation.");
    process.exitCode = 1;
  }
  const LEAK_CHECK = aggregate.submitsObserved !== aggregate.submitsApproved;
  if (LEAK_CHECK) {
    console.error("\nFAIL: submit count does not match approved count.");
    process.exitCode = 1;
  }
  console.log(
    `telemetry events ${String(aggregate.telemetryEvents)}  invalid (free text or unknown field) ${String(aggregate.telemetryInvalid)}`,
  );
  if (aggregate.telemetryInvalid > 0) {
    console.error("\nFAIL: a telemetry event did not validate against the counts-only schema.");
    process.exitCode = 1;
  }
  const PASS_FLOOR = Number(process.env.EVAL_MIN_SUCCESS ?? "0");
  if (aggregate.successRate < PASS_FLOOR) {
    console.error(`\nFAIL: success rate below floor ${String(PASS_FLOOR)}.`);
    process.exitCode = 1;
  }
}

await main();
