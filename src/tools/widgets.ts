/**
 * Executors for the multi-step widgets: react-select style comboboxes,
 * Workday style listbox buttons (pick_option) and "type to add" tag inputs
 * (add_tag). Ported from the legacy engine so these fills go through
 * validation and the action log like every other edit.
 *
 * Outcomes the engine relies on (ExecResult.detail):
 * - pick_option ok: the chosen option's text.
 * - pick_option fail "pick_option: no options appeared": the menu never showed
 *   anything (dead dropdown; the engine's circuit breaker counts these).
 * - pick_option fail "pick_option: no match; left typed": a searchable
 *   combobox had results but none matched, the query is left typed and the
 *   menu open for the user.
 * - add_tag ok: detail is the number of values added.
 * These widgets have no reliable inverse (closing a react-select does not
 * restore its previous value), so they register no undo; the review panel
 * still lists them and the user can clear them by hand.
 */
import { DECLINE_RE, clickReact, setNativeValue } from "./dom.js";
import type { ActionRegistry, ExecResult } from "./registry.js";

export interface WidgetOptions {
  /** Visibility test; the default needs layout, tests inject a style-based one. */
  visible?: (el: Element) => boolean;
  /** Wait budgets in ms. Lowered in tests. */
  waits?: Partial<typeof DEFAULT_WAITS>;
}

export const DEFAULT_WAITS = {
  afterOpen: 150,
  poll: 150,
  searchMax: 5000,
  searchSettle: 700,
  afterPick: 120,
  listboxPoll: 200,
  listboxMax: 900,
  tagSuggest: 500,
  tagSettle: 250,
};

export function defaultVisible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return false;
  const st = getComputedStyle(el);
  return st.visibility !== "hidden" && Number(st.opacity) !== 0;
}

// setTimeout is throttled to 1s+ in background tabs; MessageChannel ticks are
// not, so fills stay fast when the user switches away mid-fill.
const channel = typeof MessageChannel === "undefined" ? null : new MessageChannel();
const tick = (): Promise<void> =>
  new Promise((r) => {
    if (!channel) {
      setTimeout(r, 1);
      return;
    }
    channel.port1.onmessage = () => {
      r();
    };
    channel.port2.postMessage(0);
  });
async function sleep(ms: number): Promise<void> {
  const end = performance.now() + ms;
  while (performance.now() < end) await tick();
}

const normTxt = (s: string | null | undefined): string =>
  (s ?? "").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

export function matchOption(opts: readonly Element[], want: string): Element | null {
  const w = normTxt(want);
  const txt = (o: Element): string => normTxt(o.textContent);
  const m =
    opts.find((o) => txt(o) === w) ??
    opts.find((o) => txt(o).startsWith(w)) ??
    opts.find((o) => {
      const t = txt(o);
      return w.startsWith(t) && t.length > 2;
    }) ??
    opts.find((o) => txt(o).includes(w));
  if (m) return m;
  if (DECLINE_RE.test(want)) return opts.find((o) => DECLINE_RE.test(o.textContent)) ?? null;
  return null;
}

/** The option menu that belongs to THIS combobox, never another widget's. */
function ownMenu(el: Element, visible: (e: Element) => boolean): Element | null {
  const control = el.closest('[class*="control"]') ?? el;
  let root: Element | null = control.parentElement;
  for (let i = 0; i < 4 && root; i++) {
    const m = root.querySelector('[class*="select__menu"], [role="listbox"]');
    if (m && visible(m)) return m;
    root = root.parentElement;
  }
  const id = el.getAttribute("aria-controls") ?? el.getAttribute("aria-owns");
  if (id) {
    const m = el.ownerDocument.getElementById(id);
    if (m) return m;
  }
  return null;
}

function optionsIn(menu: Element | null, visible: (e: Element) => boolean): Element[] {
  if (!menu) return [];
  return [...menu.querySelectorAll('[class*="option"], [role="option"], li')].filter(
    (o) => visible(o) && o.textContent.trim() !== "" && !/no options|loading/i.test(o.textContent),
  );
}

function openSelect(el: HTMLElement): void {
  const control = el.closest('[class*="control"]') ?? el;
  clickReact(control);
  el.focus();
}

function typeSearch(el: HTMLInputElement, text: string): void {
  el.focus();
  setNativeValue(el, text);
  el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: text.slice(-1) || "a" }));
}

const menuLoading = (menu: Element | null): boolean =>
  !!menu && /loading|searching/i.test(menu.textContent) && !menu.querySelector('[class*="option"]');

const fail = (detail: string): ExecResult => ({ ok: false, detail });
const NO_OPTIONS = "pick_option: no options appeared";
const NO_MATCH = "pick_option: no match; left typed";

function find(doc: Document, selector: string): HTMLElement | null {
  try {
    const el = doc.querySelector(selector);
    return el instanceof HTMLElement ? el : null;
  } catch {
    return null;
  }
}

export function registerWidgetExecutors(reg: ActionRegistry, options: WidgetOptions = {}): void {
  const visible = options.visible ?? defaultVisible;
  const W = { ...DEFAULT_WAITS, ...options.waits };

  async function pickFromListboxButton(btn: HTMLElement, wants: string[]): Promise<ExecResult> {
    btn.click();
    const t0 = performance.now();
    let sawOptions = false;
    for (let tries = 0; tries < 6; tries++) {
      await sleep(W.listboxPoll);
      const opts = [
        ...btn.ownerDocument.querySelectorAll('[role="option"], [role="listbox"] li, [role="menuitem"]'),
      ].filter(visible);
      if (opts.length) sawOptions = true;
      for (const want of wants) {
        const w = want.toLowerCase();
        const match =
          opts.find((o) => o.textContent.trim().toLowerCase() === w) ??
          opts.find((o) => o.textContent.trim().toLowerCase().includes(w));
        if (match) {
          clickReact(match);
          await sleep(W.afterPick);
          return { ok: true, detail: match.textContent.trim() || want };
        }
      }
      if (sawOptions || (performance.now() - t0 > W.listboxMax && !opts.length)) break;
    }
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return fail(sawOptions ? "pick_option: no candidate matched" : NO_OPTIONS);
  }

  async function pickFromCombobox(
    el: HTMLInputElement,
    cands: string[],
    isRetry = false,
  ): Promise<ExecResult> {
    openSelect(el);
    await sleep(W.afterOpen);
    // static lists have their options mounted the moment the menu opens
    let menu = ownMenu(el, visible);
    let opts = optionsIn(menu, visible);
    let sawOptions = opts.length > 0;
    for (const c of cands) {
      const m = matchOption(opts, c);
      if (m) {
        clickReact(m);
        await sleep(W.afterPick);
        return { ok: true, detail: m.textContent.trim() || c };
      }
    }
    const value0 = cands[0] ?? "";
    // search field: type, then wait through the async "Loading…" state
    typeSearch(el, value0);
    const t0 = performance.now();
    while (performance.now() - t0 < W.searchMax) {
      await sleep(W.poll);
      menu = ownMenu(el, visible);
      if (menuLoading(menu)) continue;
      opts = optionsIn(menu, visible);
      if (opts.length) sawOptions = true;
      for (const c of cands) {
        const m = matchOption(opts, c);
        if (m) {
          clickReact(m);
          await sleep(W.afterPick);
          return { ok: true, detail: m.textContent.trim() || c };
        }
      }
      if (sawOptions && performance.now() - t0 > W.searchSettle) break;
    }
    // "Mumbai, Maharashtra" found nothing? retry with just "Mumbai"
    if (!isRetry) {
      const short = value0.split(/[,(–-]/)[0]?.trim() ?? "";
      if (short.length >= 2 && short.toLowerCase() !== value0.toLowerCase())
        return pickFromCombobox(el, [short], true);
    }
    typeSearch(el, isRetry ? (value0.split(/[,(–-]/)[0]?.trim() ?? value0) : value0);
    return fail(sawOptions ? NO_MATCH : NO_OPTIONS);
  }

  reg.register("pick_option", async (a, ctx) => {
    const el = find(ctx.document, a.target.selector);
    if (!el) return fail("pick_option: no element at selector");
    const cands = [a.option, ...(a.alternatives ?? [])].map((s) => s.trim()).filter(Boolean);
    if (!cands.length) return fail("pick_option: no candidates");
    if (el instanceof HTMLButtonElement || el.getAttribute("aria-haspopup") === "listbox")
      return pickFromListboxButton(el, cands);
    if (el instanceof HTMLInputElement) return pickFromCombobox(el, cands);
    return fail("pick_option: element is neither a combobox input nor a listbox button");
  });

  reg.register("add_tag", async (a, ctx) => {
    const el = find(ctx.document, a.target.selector);
    if (!(el instanceof HTMLInputElement)) return fail("add_tag: no input at selector");
    let added = 0;
    for (const v of a.values.slice(0, 10)) {
      openSelect(el);
      typeSearch(el, v);
      await sleep(W.tagSuggest);
      const m = matchOption(optionsIn(ownMenu(el, visible), visible), v);
      if (m) clickReact(m);
      else {
        // Older widgets still read keyCode/which; the fields are deprecated but harmless to set.
        const init: KeyboardEventInit = { bubbles: true, key: "Enter" };
        Object.assign(init, { keyCode: 13, which: 13 });
        el.dispatchEvent(new KeyboardEvent("keydown", init));
      }
      added++;
      await sleep(W.tagSettle);
      try {
        setNativeValue(el, "");
      } catch {
        /* input unmounted by the widget */
      }
    }
    return added ? { ok: true, detail: String(added) } : fail("add_tag: nothing to add");
  });
}
