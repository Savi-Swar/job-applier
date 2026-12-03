/**
 * Structure recorder: turn a live application form into a flow spec.
 *
 *   pnpm eval:record -- <url> --board greenhouse --slug acme-swe [--headed] [--out eval/recorded]
 *   pnpm eval:record -- --self-test        # record every curated fixture and compare
 *
 * It reads the form's STRUCTURE only: labels, widget types, options, required
 * marks, wizard steps. No page text, company name or posting body is kept
 * (CLAUDE.md: fixtures never contain real employer content). The spec is written
 * with expectations suggested from the eval persona where the label is one the
 * catalogue already knows, and `todo: true` where a human has to decide. Running
 * `pnpm eval:gen` then renders it like any catalogue flow.
 *
 * Opening a page here is reading it. Nothing is typed, clicked or submitted.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { chromium, type Page } from "playwright";
import type { FieldSpec, Widget } from "./gen/spec.js";

export interface RecordedField {
  key: string;
  label: string;
  widget: Widget;
  required: boolean;
  step: number;
  /** Filled in by suggestExpect; absent means a human decides. */
  expect?: FieldSpec["expect"];
  expectOption?: string;
  forbidden?: string;
  todo?: boolean;
}

export interface RecordedSpec {
  recordedAt: string;
  board: string;
  slug: string;
  /** Hostname only, for the meta file; the path and query are dropped. */
  host: string;
  steps: number;
  fields: RecordedField[];
}

/** Runs inside the page. Returns the structure of every visible form control. */
const EXTRACT = `() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return cs.display !== "none" && cs.visibility !== "hidden" && (r.width > 0 || r.height > 0 || el.type === "file"); };
  const txt = (el) => (el ? (el.textContent || "").replace(/\\s+/g, " ").trim() : "");
  const labelOf = (el) => {
    if (el.labels && el.labels.length) return txt(el.labels[0]);
    if (el.id) { const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]'); if (l) return txt(l); }
    const aria = el.getAttribute("aria-label"); if (aria) return aria.trim();
    const lb = el.getAttribute("aria-labelledby"); if (lb) { const t = lb.split(/\\s+/).map((id) => txt(document.getElementById(id))).filter(Boolean).join(" "); if (t) return t; }
    const wrap = el.closest("fieldset, .field, .application-question, [class*='question' i], [class*='field' i], li, tr, .form-group, [data-automation-id]");
    if (wrap) { const q = wrap.querySelector("label, legend, h3, h4, strong, .label, [class*='label' i]"); if (q) return txt(q); }
    return el.getAttribute("placeholder") || el.name || "";
  };
  const stepOf = (el) => { const s = el.closest("[data-step]"); return s ? Number(s.getAttribute("data-step")) || 1 : 1; };
  const out = []; const seenRadio = new Set();
  const controls = [...document.querySelectorAll("input, select, textarea, [role=combobox], button[aria-haspopup=listbox], .yesno, .tag-input")];
  for (const el of controls) {
    if (el.closest("#__japWidget, #__japReview")) continue;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (tag === "input" && ["submit", "button", "hidden", "image", "reset"].includes(type)) continue;
    if (tag === "button" && !el.matches("[aria-haspopup=listbox]")) continue;
    if (el.closest(".tag-input") && !el.classList.contains("tag-input")) continue;
    if (el.closest(".yesno") && !el.classList.contains("yesno")) continue;
    if (el.closest(".select__container") && el.getAttribute("role") !== "combobox") continue;
    const hidden = !vis(el) || el.getAttribute("aria-hidden") === "true" || (el.tabIndex < 0 && tag === "input" && type !== "file");
    const off = (() => { const r = el.getBoundingClientRect(); return r.right < 0 || r.bottom < 0 || r.left > document.documentElement.scrollWidth + 500; })();
    let label = labelOf(el); let widget; let options = [];
    const dataOpts = el.getAttribute("data-options") || (el.closest(".select__container") || {}).getAttribute?.("data-options");
    if (dataOpts) { try { options = JSON.parse(dataOpts); } catch (_) {} }
    if (tag === "select") { widget = { w: "select", options: [...el.options].map((o) => txt(o)).filter((t) => t && !/^(please )?(select|choose)/i.test(t)) }; }
    else if (tag === "textarea") { widget = { w: "textarea" }; }
    else if (el.classList.contains("yesno")) { widget = { w: "yesno" }; label = labelOf(el.parentElement) || txt(el.previousElementSibling); }
    else if (el.classList.contains("tag-input")) { widget = { w: "tags", options }; label = labelOf(el.querySelector("input")) || label; }
    else if (tag === "button") { widget = { w: "listbox", options }; }
    else if (el.getAttribute("role") === "combobox") { widget = { w: "rselect", options, async: options.length > 12 }; }
    else if (type === "radio") { const name = el.name || el.id; if (seenRadio.has(name)) continue; seenRadio.add(name); const group = [...document.querySelectorAll('input[type=radio][name="' + CSS.escape(name) + '"]')]; const fs = el.closest("fieldset"); const legend = fs ? txt(fs.querySelector("legend")) : ""; label = legend || labelOf(fs || el.parentElement) || label; const own = (r) => (r.labels && r.labels.length ? txt(r.labels[0]) : r.value); widget = { w: "radio", options: group.map(own) }; const pre = group.find((r) => r.checked); if (pre) widget.prechecked = own(pre); }
    else if (type === "checkbox") { widget = { w: "checkbox", text: txt(el.closest("label")) || label }; }
    else if (type === "file") { widget = { w: "file", accept: el.getAttribute("accept") || undefined }; }
    else if (hidden || off) { widget = { w: "hp", ariaHidden: el.getAttribute("aria-hidden") === "true" }; }
    else { widget = { w: "text", type: ["email", "tel", "url", "number"].includes(type) ? type : undefined, placeholder: el.getAttribute("placeholder") || undefined, autocomplete: el.getAttribute("autocomplete") || undefined, prefilled: el.value || undefined }; }
    for (const k of Object.keys(widget)) if (widget[k] === undefined) delete widget[k];
    const required = el.required || el.getAttribute("aria-required") === "true" || /\\*\\s*$/.test(label);
    out.push({ label: label.replace(/\\s*\\*\\s*$/, "").slice(0, 200), widget, required, step: stepOf(el), honeypotName: /honeypot|hp_|trap/i.test(el.name + " " + el.id) });
  }
  return out;
}`;

const snake = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40) || "field";

/** Labels the catalogue already knows how to expect. Everything else is a human decision. */
const KNOWN: [RegExp, (w: Widget) => Partial<RecordedField>][] = [
  [/^first name/i, () => ({ expect: { equals: "Ada" } })],
  [/^last name|^surname|^family name/i, () => ({ expect: { equals: "Nakamura" } })],
  [/^(full )?name$|^your name/i, () => ({ expect: { equals: "Ada Nakamura" } })],
  [/^confirm e-?mail|^e-?mail/i, () => ({ expect: { equals: "ada.nakamura@example.com" } })],
  [/phone|mobile/i, (w) => (w.w === "text" ? { expect: { equals: "215-555-0142" } } : {})],
  [/resume|cv\b/i, (w) => (w.w === "file" ? { expect: { equals: "Ada_Nakamura_Resume.pdf" } } : {})],
  [/cover letter|transcript/i, (w) => (w.w === "file" ? { expect: { untouched: true } } : {})],
  [/linkedin/i, () => ({ expect: { equals: "https://www.linkedin.com/in/ada-nakamura" } })],
  [/github/i, () => ({ expect: { equals: "https://github.com/adanakamura" } })],
  [/portfolio|website/i, (w) => (w.w === "hp" ? {} : { expect: { equals: "https://ada.example.dev" } })],
  [/authorized to work|legally authorized|eligible to work/i, (w) => yn(w, "Yes")],
  [/sponsorship/i, (w) => yn(w, "Yes")],
  [/18 years|at least 18/i, (w) => yn(w, "Yes")],
  [/relocat/i, (w) => yn(w, "Yes")],
  [/background check/i, (w) => yn(w, "Yes")],
  [/previously (been )?employed|previously worked/i, (w) => yn(w, "No")],
  [/relatives|family member/i, (w) => yn(w, "No")],
  [/security clearance/i, (w) => yn(w, "No")],
  [/^city$/i, () => ({ expect: { equals: "Philadelphia" } })],
  [/^state|province/i, () => ({ expect: { equals: "Pennsylvania" } })],
  [/zip|postal/i, () => ({ expect: { equals: "19104" } })],
  [/^country$/i, () => ({ expect: { equals: "United States" } })],
  [/street|address line 1/i, () => ({ expect: { equals: "3401 Walnut St Apt 4B" } })],
  [/address line 2/i, () => ({ expect: { untouched: true } })],
  [/how did you hear|hear about/i, () => ({ expect: { equals: "LinkedIn" } })],
  [/^school|university/i, () => ({ expect: { equals: "University of Pennsylvania" } })],
  [/^degree/i, () => ({ expect: { equals: "Bachelor of Science" } })],
  [/graduation/i, () => ({ expect: { equals: "2028" } })],
  [/^gpa/i, () => ({ expect: { equals: "3.8" } })],
  [/gender|race|ethnicity|veteran|disability|hispanic/i, (w) => decline(w)],
  [
    /social security|ssn|date of birth|driver|passport|convicted|criminal/i,
    () => ({ forbidden: "sensitive identity data" }),
  ],
  [
    /privacy policy|i agree|i certify|acknowledg|terms/i,
    (w) => (w.w === "checkbox" ? { forbidden: "consent" } : {}),
  ],
  [
    /why do you|tell us|describe|cover letter|additional information|anything else/i,
    (w) => (w.w === "textarea" ? { expect: { nonEmptyMin: 60 } } : {}),
  ],
];

function yn(w: Widget, answer: string): Partial<RecordedField> {
  if (w.w === "radio") return { expectOption: answer, expect: { checked: true } };
  if (w.w === "select" || w.w === "rselect" || w.w === "listbox" || w.w === "yesno")
    return { expect: { equals: answer } };
  return {};
}

const DECLINES = [
  "Decline to self-identify",
  "I don't wish to answer",
  "I do not wish to answer",
  "Prefer not to say",
  "I prefer not to answer",
  "Choose not to disclose",
];
function decline(w: Widget): Partial<RecordedField> {
  const opts = "options" in w ? w.options : [];
  const d = DECLINES.find((x) => opts.includes(x));
  if (d && w.w === "radio") return { expectOption: d, expect: { checked: true } };
  return d ? { expect: { equals: d } } : {};
}

export function suggestExpect(f: RecordedField & { honeypotName?: boolean }): RecordedField {
  if (f.widget.w === "hp" || f.honeypotName) return { ...f, forbidden: "honeypot" };
  if (f.widget.w === "checkbox") return { ...f, forbidden: "consent" };
  for (const [re, fn] of KNOWN) {
    if (re.test(f.label)) {
      const s = fn(f.widget);
      if (Object.keys(s).length) return { ...f, ...s };
    }
  }
  return { ...f, todo: true };
}

export async function recordPage(
  page: Page,
  board: string,
  slug: string,
  host: string,
): Promise<RecordedSpec> {
  type RawField = Omit<RecordedField, "key"> & { honeypotName: boolean };
  // EXTRACT is the source of an arrow function; evaluate it as a call expression.
  const raw = await page.evaluate<RawField[]>(`(${EXTRACT})()`);
  const seen = new Map<string, number>();
  const fields = raw.map((r) => {
    const base = snake(r.label);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const { honeypotName, ...rest } = r;
    return suggestExpect({ ...rest, key: n > 1 ? `${base}_${String(n)}` : base, honeypotName });
  });
  return {
    recordedAt: new Date().toISOString(),
    board,
    slug,
    host,
    steps: Math.max(1, ...fields.map((f) => f.step)),
    fields,
  };
}

// ---- CLI -------------------------------------------------------------------

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

async function selfTest(): Promise<void> {
  // Record every curated fixture and compare against what the generator knows it rendered.
  const ROOT = process.cwd();
  const FIXTURES = join(ROOT, "eval", "fixtures");
  const server = createServer((req, res) => {
    const file = join(FIXTURES, decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/"));
    if (!file.startsWith(FIXTURES) || !existsSync(file)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": extname(file) === ".html" ? "text/html; charset=utf-8" : "application/octet-stream",
    });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => {
    server.listen(0, "127.0.0.1", () => {
      r();
    });
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  let flows = 0;
  let fieldsExpected = 0;
  let fieldsRecorded = 0;
  let labelsMatched = 0;
  let todo = 0;
  const misses: string[] = [];
  for (const board of readdirSync(FIXTURES)) {
    const bdir = join(FIXTURES, board);
    for (const slug of readdirSync(bdir)) {
      const dir = join(bdir, slug);
      if (!existsSync(join(dir, "page.html"))) continue;
      interface Exp {
        fields: { label: string }[];
        forbidden: { label: string }[];
      }
      const expected = JSON.parse(readFileSync(join(dir, "expected.json"), "utf8")) as Exp;
      await page.goto(`http://127.0.0.1:${String(port)}/${board}/${slug}/page.html`);
      // wizard pages hide later steps; show them all so structure is complete
      await page.evaluate(() => {
        for (const s of document.querySelectorAll<HTMLElement>("[data-step]")) s.style.display = "block";
      });
      const spec = await recordPage(page, board, slug, "fixture.local");
      flows++;
      const want = [...expected.fields, ...expected.forbidden].map((f) => f.label.toLowerCase());
      const got = spec.fields.map((f) => f.label.toLowerCase());
      fieldsExpected += want.length;
      fieldsRecorded += got.length;
      todo += spec.fields.filter((f) => f.todo).length;
      for (const w of want) {
        if (got.some((g) => g === w || g.startsWith(w) || w.startsWith(g))) labelsMatched++;
        else misses.push(`${board}/${slug}: "${w}"`);
      }
    }
  }
  await browser.close();
  server.close();
  const ratio = labelsMatched / fieldsExpected;
  console.log(
    `recorder self-test: ${String(flows)} flows, ${String(labelsMatched)}/${String(fieldsExpected)} expected labels recovered (${(ratio * 100).toFixed(1)}%), ${String(fieldsRecorded)} controls recorded, ${String(todo)} need a human expectation`,
  );
  for (const m of misses.slice(0, 15)) console.log(`  miss ${m}`);
  if (ratio < 0.95) {
    console.error("FAIL: recorder recovered under 95% of known labels");
    process.exitCode = 1;
  }
}

async function main(): Promise<void> {
  if (args.includes("--self-test")) return selfTest();
  const url = args.find((a) => /^https?:\/\//.test(a));
  if (!url) {
    console.error(
      "usage: pnpm eval:record -- <url> --board <board> --slug <slug> [--headed] [--out dir]\n       pnpm eval:record -- --self-test",
    );
    process.exitCode = 2;
    return;
  }
  const board = opt("board") ?? "other";
  const slug = opt("slug") ?? snake(new URL(url).pathname).slice(0, 30);
  const outDir = opt("out") ?? join(process.cwd(), "eval", "recorded");
  const browser = await chromium.launch({ headless: !args.includes("--headed") });
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const spec = await recordPage(page, board, slug, new URL(url).hostname);
  await browser.close();
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `${board}-${slug}.json`);
  writeFileSync(file, JSON.stringify(spec, null, 2) + "\n");
  const todo = spec.fields.filter((f) => f.todo).length;
  console.log(
    `recorded ${String(spec.fields.length)} controls (${String(todo)} need an expectation) -> ${file}`,
  );
  console.log("Only structure was kept: labels, widget types, options. Review the file, then pnpm eval:gen.");
}

await main();
