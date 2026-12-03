import { beforeEach, describe, expect, it } from "vitest";
import { ConfirmGate } from "../safety/gate.js";
import { ActionLog, executeAction } from "./executor.js";
import { ActionRegistry } from "./registry.js";
import { registerWidgetExecutors } from "./widgets.js";

const target = (selector: string, label = selector) => ({ selector, label });
/** happy-dom has no layout; "visible" means not hidden by attribute or inline style. */
const visible = (el: Element): boolean =>
  !el.closest("[hidden]") && !(el instanceof HTMLElement && el.style.display === "none");
const WAITS = {
  afterOpen: 1,
  poll: 1,
  searchMax: 40,
  searchSettle: 5,
  afterPick: 1,
  listboxPoll: 1,
  listboxMax: 10,
  tagSuggest: 1,
  tagSettle: 1,
};

/** A react-select look-alike: menu mounts on control mousedown, filters on input, picks on option click. */
function mountReactSelect(
  id: string,
  options: string[],
  opts: { async?: boolean; dead?: boolean } = {},
): void {
  const root = document.createElement("div");
  root.className = "select__container";
  root.innerHTML =
    `<div class="select__control"><div class="select__value-container"><div class="select__placeholder">Select...</div>` +
    `<div class="select__input-container"><input id="${id}" class="select__input" role="combobox" aria-autocomplete="list" type="text"></div></div></div>`;
  document.body.append(root);
  const input = root.querySelector("input") as HTMLInputElement;
  const control = root.querySelector(".select__control") as HTMLElement;
  let menu: HTMLElement | null = null;
  const render = (query: string): void => {
    menu?.remove();
    menu = document.createElement("div");
    menu.className = "select__menu";
    const list = opts.dead ? [] : options.filter((o) => o.toLowerCase().includes(query.toLowerCase()));
    if (opts.async && query && list.length) {
      menu.textContent = "Loading…";
      const m = menu;
      setTimeout(() => {
        m.innerHTML = list.map((o) => `<div class="select__option">${o}</div>`).join("");
      }, 3);
    } else menu.innerHTML = list.map((o) => `<div class="select__option">${o}</div>`).join("");
    root.append(menu);
    menu.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (!t.classList.contains("select__option")) return;
      root.dataset.value = t.textContent;
      menu?.remove();
      menu = null;
    });
  };
  control.addEventListener("mousedown", () => {
    render("");
  });
  input.addEventListener("input", () => {
    render(input.value);
  });
}

function mountListbox(id: string, options: string[], dead = false): void {
  const btn = document.createElement("button");
  btn.id = id;
  btn.type = "button";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.textContent = "Select One";
  document.body.append(btn);
  btn.addEventListener("click", () => {
    if (dead) return;
    const ul = document.createElement("ul");
    ul.setAttribute("role", "listbox");
    ul.innerHTML = options.map((o) => `<li role="option">${o}</li>`).join("");
    document.body.append(ul);
    ul.addEventListener("click", (e) => {
      const li = (e.target as HTMLElement).closest("li");
      if (!li) return;
      btn.textContent = li.textContent;
      ul.remove();
    });
  });
}

function mountTags(id: string, suggestions: string[]): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "tag-input";
  wrap.dataset.value = "";
  wrap.innerHTML = `<span class="tags"></span><input id="${id}" role="combobox" aria-autocomplete="list" type="text">`;
  document.body.append(wrap);
  const input = wrap.querySelector("input") as HTMLInputElement;
  const add = (v: string): void => {
    const cur = wrap.dataset.value ? wrap.dataset.value.split("|") : [];
    wrap.dataset.value = [...cur, v].join("|");
  };
  let menu: HTMLElement | null = null;
  input.addEventListener("input", () => {
    menu?.remove();
    menu = null;
    const list = suggestions.filter(
      (s) => input.value && s.toLowerCase().startsWith(input.value.toLowerCase()),
    );
    if (!list.length) return;
    menu = document.createElement("ul");
    menu.setAttribute("role", "listbox");
    menu.innerHTML = list.map((o) => `<li role="option">${o}</li>`).join("");
    wrap.append(menu);
    menu.addEventListener("click", (e) => {
      const li = (e.target as HTMLElement).closest("li");
      if (li) add(li.textContent);
    });
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && input.value.trim()) add(input.value.trim());
  });
  return wrap;
}

describe("widget executors", () => {
  let reg: ActionRegistry;
  let log: ActionLog;
  beforeEach(() => {
    document.body.innerHTML = "";
    reg = new ActionRegistry(new ConfirmGate());
    registerWidgetExecutors(reg, { visible, waits: WAITS });
    log = new ActionLog();
  });
  const run = (input: unknown) => executeAction(reg, log, input, { document });
  const pick = (selector: string, option: string, alternatives?: string[]) =>
    run({
      id: "p",
      kind: "pick_option",
      target: target(selector),
      option,
      ...(alternatives ? { alternatives } : {}),
    });

  it("picks from a static react-select by candidate priority and decline wording", async () => {
    mountReactSelect("eeo", ["Male", "Female", "I don't wish to answer"]);
    const e = await pick("#eeo", "Nonbinary", ["Decline to self-identify"]);
    expect(e.ok).toBe(true);
    expect(e.detail).toBe("I don't wish to answer");
    expect(document.querySelector<HTMLElement>(".select__container")?.dataset.value).toBe(
      "I don't wish to answer",
    );
  });

  it("types into an async search list, waits through Loading…, and retries with the prefix", async () => {
    mountReactSelect("school", ["University of Pennsylvania", "Penn State"], { async: true });
    const e = await pick("#school", "University of Pennsylvania, Philadelphia");
    expect(e.ok).toBe(true);
    expect(e.detail).toBe("University of Pennsylvania");
  });

  it("reports a dead dropdown and a no-match search differently", async () => {
    mountReactSelect("dead", ["A"], { dead: true });
    expect((await pick("#dead", "A")).detail).toBe("pick_option: no options appeared");
    mountReactSelect("city", ["Boston", "Austin"]);
    const e = await pick("#city", "Zzyzx");
    expect(e.ok).toBe(false);
    expect(e.detail).toBe("pick_option: no match; left typed");
    expect((document.querySelector("#city") as HTMLInputElement).value).toBe("Zzyzx");
  });

  it("opens a listbox button once and tries every candidate", async () => {
    mountListbox("lb", ["Select One", "Bachelor's Degree", "Master's Degree"]);
    const e = await pick("#lb", "PhD", ["Master's"]);
    expect(e.ok).toBe(true);
    expect(e.detail).toBe("Master's Degree");
    expect(document.querySelector("#lb")?.textContent).toBe("Master's Degree");
    mountListbox("deadlb", [], true);
    expect((await pick("#deadlb", "x")).detail).toBe("pick_option: no options appeared");
  });

  it("adds tags from suggestions or as free text, capped at ten", async () => {
    const wrap = mountTags("skills", ["Python", "PyTorch"]);
    const e = await run({
      id: "t",
      kind: "add_tag",
      target: target("#skills"),
      values: ["Python", "Rust", ...Array.from({ length: 12 }, (_, i) => `S${String(i)}`)],
    });
    expect(e.ok).toBe(true);
    expect(e.detail).toBe("10");
    expect(wrap.dataset.value?.split("|").slice(0, 2)).toEqual(["Python", "Rust"]);
  });

  it("rejects unknown keys and a missing option through the validator", async () => {
    mountListbox("v", ["A"]);
    expect((await run({ id: "x", kind: "pick_option", target: target("#v") })).ok).toBe(false);
    expect(
      (await run({ id: "x", kind: "pick_option", target: target("#v"), option: "A", extra: 1 })).ok,
    ).toBe(false);
    expect(
      (await run({ id: "x", kind: "pick_option", target: target("#nope"), option: "A" })).detail,
    ).toMatch(/no element/);
  });
});
