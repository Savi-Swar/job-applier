import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REVIEW_ID } from "./review.js";
import { createSafetyRuntime, findSubmitControl, type SafetyRuntime } from "./submit.js";

describe("review-and-submit flow", () => {
  let rt: SafetyRuntime;
  let submitted: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    document.body.innerHTML = `
      <form id="f">
        <label for="n">Name</label><input id="n">
        <button id="add" type="button">Add another education</button>
        <button id="go" type="submit">Submit application</button>
      </form>`;
    submitted = vi.fn((e: Event) => {
      e.preventDefault();
    });
    document.getElementById("f")!.addEventListener("submit", submitted as unknown as EventListener);
    rt = createSafetyRuntime(document, { trustedGraceMs: 0 });
  });
  afterEach(() => {
    rt.guard.uninstall();
    document.getElementById(REVIEW_ID)?.remove();
  });

  const entries = [
    { label: "Name", value: "Ada", source: "profile" as const },
    { label: "Why us?", value: "Because…", source: "ai" as const },
  ];

  it("finds the submit control and prefers submit wording", () => {
    expect(findSubmitControl(document)?.id).toBe("go");
    document.body.innerHTML = "<div><button type='button'>Nothing</button></div>";
    expect(findSubmitControl(document)).toBeNull();
  });

  it("renders the review panel with every entry and flags AI drafts", async () => {
    const p = rt.reviewAndSubmit(entries);
    await Promise.resolve();
    const panel = document.getElementById(REVIEW_ID)!;
    expect(panel.querySelectorAll("tr")).toHaveLength(2);
    expect(panel.textContent).toContain("1 AI draft");
    expect(panel.textContent).toContain("Ada");
    (panel.querySelector('[data-act="close"]') as HTMLElement).click();
    expect(await p).toMatchObject({ status: "declined" });
    expect(submitted).not.toHaveBeenCalled();
    expect(document.getElementById(REVIEW_ID)).toBeNull();
  });

  it("a synthetic click on the panel's Submit button is a denial, not an approval", async () => {
    const p = rt.reviewAndSubmit(entries);
    await Promise.resolve();
    (document.querySelector(`#${REVIEW_ID} [data-act="submit"]`) as HTMLElement).click();
    expect(await p).toMatchObject({ status: "declined" });
    expect(submitted).not.toHaveBeenCalled();
    expect(rt.gate.summary()).toMatchObject({ approved: 0, denied: 1, executed: 0 });
  });

  it("a trusted click on the panel's Submit button submits exactly once, with an audit trail", async () => {
    const p = rt.reviewAndSubmit(entries);
    await Promise.resolve();
    const btn = document.querySelector(`#${REVIEW_ID} [data-act="submit"]`) as HTMLElement;
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "isTrusted", { value: true });
    btn.dispatchEvent(ev);
    expect(await p).toMatchObject({ status: "submitted" });
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(rt.gate.summary()).toMatchObject({ approved: 1, executed: 1, blocked: 0 });
    expect(rt.guard.allowed).toBe(1);
    expect(rt.gate.liveTokens).toBe(0);
  });

  it("Undo all calls the hook and declines", async () => {
    const onUndoAll = vi.fn();
    const p = rt.reviewAndSubmit(entries, { onUndoAll });
    await Promise.resolve();
    (document.querySelector(`#${REVIEW_ID} [data-act="undo"]`) as HTMLElement).click();
    expect(await p).toMatchObject({ status: "declined" });
    expect(onUndoAll).toHaveBeenCalledTimes(1);
  });

  it("Escape declines", async () => {
    const p = rt.reviewAndSubmit(entries);
    await Promise.resolve();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(await p).toMatchObject({ status: "declined" });
  });

  it("reports no_control when the page has no submit button", async () => {
    document.body.innerHTML = "<form><input></form>";
    expect(await rt.reviewAndSubmit(entries)).toMatchObject({ status: "no_control" });
  });

  it("an engine bug that clicks the real submit button directly is stopped", () => {
    (document.getElementById("go") as HTMLElement).click();
    expect(submitted).not.toHaveBeenCalled();
    expect(rt.guard.blocked).toBe(1);
  });
});
