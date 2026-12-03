/**
 * DOM executors for the reversible fill actions. Registered on the content
 * script's ActionRegistry so the legacy engine can route every simple edit
 * through validation, the action log and undo. Multi-step widgets (react-select,
 * Workday listboxes, tag inputs) stay in the engine until they get their own kinds.
 */
import type { ActionRegistry, ExecResult } from "./registry.js";

/** Set a value the way React expects: native setter + input + change. */
export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, "value");
  if (desc?.set) desc.set.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Fire the pointer sequence React widgets listen for. */
export function clickReact(el: Element): void {
  const view = el.ownerDocument.defaultView;
  for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"])
    el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view }));
}

const US_STATES: Readonly<Record<string, string>> = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  florida: "FL",
  georgia: "GA",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  pennsylvania: "PA",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
  "district of columbia": "DC",
};
const STATE_BY_ABBR: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(US_STATES).map(([n, a]) => [a.toLowerCase(), n]),
);

export const DECLINE_RE =
  /decline|prefer not|(don'?t|do not|not|choose not|rather not)\s+(wish\s+)?(to\s+)?(want\s+)?(to\s+)?(answer|disclose|identif|say|specify|state|provide)/i;

const norm = (s: string): string => s.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

/** Find the <option> for a wanted value: exact value/text, then contains, then state abbreviations, then decline wording. */
export function findOption(select: HTMLSelectElement, want: string): HTMLOptionElement | null {
  const w = norm(want);
  const opts = [...select.options];
  const by = (q: string): HTMLOptionElement | undefined =>
    opts.find((o) => norm(o.value) === q || norm(o.textContent) === q) ??
    opts.find((o) => q.length > 2 && norm(o.textContent).includes(q));
  let opt = by(w);
  const abbr = US_STATES[w];
  if (!opt && abbr)
    opt = opts.find(
      (o) => norm(o.textContent) === abbr.toLowerCase() || norm(o.value) === abbr.toLowerCase(),
    );
  const full = STATE_BY_ABBR[w];
  if (!opt && full) opt = by(full);
  if (!opt && DECLINE_RE.test(want)) opt = opts.find((o) => DECLINE_RE.test(o.textContent));
  return opt ?? null;
}

export type FileResolver = (fileId: string) => Promise<File | null>;

function q<T extends Element>(doc: Document, selector: string, ctor: new () => T): T | null {
  let el: Element | null;
  try {
    el = doc.querySelector(selector);
  } catch {
    return null;
  }
  return el instanceof ctor ? el : null;
}

const fail = (detail: string): ExecResult => ({ ok: false, detail });

/**
 * Register the DOM executors. `files` resolves attach_file ids to File objects
 * (the content script reads resumes from extension storage).
 */
export function registerDomExecutors(reg: ActionRegistry, files: FileResolver): void {
  reg.register("fill_text", (a, ctx) => {
    const el =
      q(ctx.document, a.target.selector, HTMLInputElement) ??
      q(ctx.document, a.target.selector, HTMLTextAreaElement);
    if (!el) return fail("fill_text: no input/textarea at selector");
    if (
      el instanceof HTMLInputElement &&
      ["checkbox", "radio", "file", "submit", "button", "hidden"].includes(el.type)
    )
      return fail(`fill_text: refusing input type ${el.type}`);
    const prev = el.value;
    setNativeValue(el, a.value);
    return {
      ok: true,
      undo: () => {
        setNativeValue(el, prev);
        el.style.outline = "";
      },
    };
  });

  reg.register("fill_number", (a, ctx) => {
    const el = q(ctx.document, a.target.selector, HTMLInputElement);
    if (!el || !["number", "text", "tel", ""].includes(el.type))
      return fail("fill_number: no numeric input at selector");
    const prev = el.value;
    setNativeValue(el, String(a.value));
    return {
      ok: true,
      undo: () => {
        setNativeValue(el, prev);
        el.style.outline = "";
      },
    };
  });

  reg.register("select_option", (a, ctx) => {
    const el = q(ctx.document, a.target.selector, HTMLSelectElement);
    if (!el) return fail("select_option: no <select> at selector");
    const opt = findOption(el, a.option);
    if (!opt) return fail(`select_option: no option matches "${a.option}"`);
    const prev = el.value;
    el.value = opt.value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return {
      ok: true,
      detail: opt.textContent.trim(),
      undo: () => {
        el.value = prev;
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.style.outline = "";
      },
    };
  });

  reg.register("choose_radio", (a, ctx) => {
    const el = q(ctx.document, a.target.selector, HTMLInputElement);
    if (el?.type !== "radio") return fail("choose_radio: no radio at selector");
    const group = el.name
      ? [
          ...ctx.document.querySelectorAll<HTMLInputElement>(
            `input[type=radio][name="${CSS.escape(el.name)}"]`,
          ),
        ]
      : [el];
    const prevChecked = group.find((r) => r.checked) ?? null;
    clickReact(el);
    if (!el.checked) el.checked = true;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return {
      ok: true,
      undo: () => {
        el.checked = false;
        if (prevChecked) prevChecked.checked = true;
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.style.outline = "";
      },
    };
  });

  reg.register("set_checkbox", (a, ctx) => {
    const el = q(ctx.document, a.target.selector, HTMLInputElement);
    if (el?.type !== "checkbox") return fail("set_checkbox: no checkbox at selector");
    const prev = el.checked;
    if (prev !== a.checked) clickReact(el);
    if (el.checked !== a.checked) el.checked = a.checked;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return {
      ok: true,
      undo: () => {
        el.checked = prev;
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.style.outline = "";
      },
    };
  });

  reg.register("attach_file", async (a, ctx) => {
    const el = q(ctx.document, a.target.selector, HTMLInputElement);
    if (el?.type !== "file") return fail("attach_file: no file input at selector");
    const file = await files(a.fileId);
    if (!file) return fail(`attach_file: unknown file ${a.fileId}`);
    const dt = new DataTransfer();
    dt.items.add(file);
    el.files = dt.files;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return {
      ok: true,
      detail: file.name,
      undo: () => {
        el.value = "";
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.style.outline = "";
      },
    };
  });

  reg.register("highlight", (a, ctx) => {
    const el = q(ctx.document, a.target.selector, HTMLElement);
    if (!el) return fail("highlight: no element");
    const prev = el.style.outline;
    el.style.outline = `2px solid ${a.color}`;
    el.style.outlineOffset = "1px";
    return {
      ok: true,
      undo: () => {
        el.style.outline = prev;
      },
    };
  });

  reg.register("scroll_to", (a, ctx) => {
    const el = q(ctx.document, a.target.selector, HTMLElement);
    if (!el) return fail("scroll_to: no element");
    el.scrollIntoView({ block: "center" });
    return { ok: true };
  });

  reg.register("read_page", (_a, ctx) => ({ ok: true, detail: ctx.document.title }));
}
