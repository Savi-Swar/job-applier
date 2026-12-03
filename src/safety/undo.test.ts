import { describe, expect, it } from "vitest";
import { UndoStack } from "./undo.js";

const setValue = (el: HTMLElement, v: string): void => {
  (el as HTMLInputElement).value = v;
  el.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("UndoStack", () => {
  it("reverts text, select, radio and checkbox edits newest first", () => {
    document.body.innerHTML = `
      <input id="t" value="old">
      <select id="s"><option value="a">a</option><option value="b">b</option></select>
      <input id="r" type="radio" name="g">
      <input id="c" type="checkbox" checked>`;
    const t = document.getElementById("t") as HTMLInputElement;
    const s = document.getElementById("s") as HTMLSelectElement;
    const r = document.getElementById("r") as HTMLInputElement;
    const c = document.getElementById("c") as HTMLInputElement;
    const stack = new UndoStack(setValue);
    stack.record({ el: t, kind: "text", prev: t.value, actionId: "1" });
    t.value = "new";
    stack.record({ el: s, kind: "select", prev: s.value, actionId: "2" });
    s.value = "b";
    stack.record({ el: r, kind: "radio", prev: false, actionId: "3" });
    r.checked = true;
    stack.record({ el: c, kind: "checkbox", prev: true, actionId: "4" });
    c.checked = false;
    expect(stack.size).toBe(4);
    expect(stack.undoAll()).toBe(4);
    expect(t.value).toBe("old");
    expect(s.value).toBe("a");
    expect(r.checked).toBe(false);
    expect(c.checked).toBe(true);
    expect(stack.size).toBe(0);
  });

  it("survives detached elements and clears", () => {
    const el = document.createElement("input");
    const stack = new UndoStack(() => {
      throw new Error("gone");
    });
    stack.record({ el, kind: "text", prev: "x", actionId: "1" });
    expect(stack.undoAll()).toBe(0);
    stack.record({ el, kind: "text", prev: "x", actionId: "1" });
    stack.clear();
    expect(stack.size).toBe(0);
  });
});
