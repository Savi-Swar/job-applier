import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmGate } from "./gate.js";
import { ACTION_ATTR, TOKEN_ATTR, installSubmitGuard, type GuardHandle } from "./guard.js";

const approve = (req: { actionId: string }) => ({ approved: true, actionId: req.actionId });

describe("SubmitGuard (invariant 9 and 10)", () => {
  let gate: ConfirmGate;
  let handle: GuardHandle;
  let submitted: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.body.innerHTML = `
      <form id="f">
        <input id="name" type="text">
        <button id="toggle" type="button">Yes</button>
        <button id="plain">Save and continue</button>
        <button id="submit" type="submit">Submit application</button>
        <input id="isubmit" type="submit" value="Send">
      </form>
      <button id="outside" type="button">Apply now</button>`;
    submitted = vi.fn((e: Event) => {
      e.preventDefault();
    });
    document.getElementById("f")!.addEventListener("submit", submitted as unknown as EventListener);
    gate = new ConfirmGate({ confirmer: approve });
    handle = installSubmitGuard(document, gate, { trustedGraceMs: 0 });
  });
  afterEach(() => handle.uninstall());

  const click = (id: string) => (document.getElementById(id) as HTMLElement).click();

  it("blocks a synthetic click on button[type=submit]", () => {
    click("submit");
    expect(submitted).not.toHaveBeenCalled();
    expect(handle.blocked).toBe(1);
    expect(gate.audit.at(-1)).toMatchObject({ kind: "submit_form", decision: "blocked" });
    expect(gate.audit.at(-1)?.reason).toMatch(/ungated synthetic click/);
  });

  it("blocks a synthetic click on a type-less button inside a form", () => {
    click("plain");
    expect(submitted).not.toHaveBeenCalled();
    expect(handle.blocked).toBe(1);
  });

  it("blocks a synthetic click on input[type=submit] and on a submit-worded button outside a form", () => {
    click("isubmit");
    click("outside");
    expect(submitted).not.toHaveBeenCalled();
    expect(handle.blocked).toBe(2);
  });

  it("blocks form.submit() and requestSubmit() from the extension world", () => {
    const form = document.getElementById("f") as HTMLFormElement;
    form.submit();
    expect(handle.blocked).toBe(1);
    expect(gate.audit.at(-1)?.reason).toMatch(/form.submit\(\)/);
    form.requestSubmit();
    expect(submitted).not.toHaveBeenCalled();
    expect(handle.blocked).toBe(2);
  });

  it("does not interfere with ordinary buttons or text input", () => {
    const toggled = vi.fn();
    document.getElementById("toggle")!.addEventListener("click", toggled);
    click("toggle");
    expect(toggled).toHaveBeenCalledTimes(1);
    expect(handle.blocked).toBe(0);
    expect(gate.audit).toHaveLength(0);
  });

  it("lets a human (isTrusted) click through untouched", () => {
    // DOM APIs cannot mint trusted events; emulate the property the guard reads.
    const btn = document.getElementById("submit") as HTMLButtonElement;
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "isTrusted", { value: true });
    btn.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    expect(handle.blocked).toBe(0);
    expect(gate.audit).toHaveLength(0);
  });

  it("lets a gated synthetic click through exactly once and consumes the token", async () => {
    const action = { id: "s1", kind: "submit_form" as const, description: "submit" };
    const token = await gate.request(action);
    const btn = document.getElementById("submit") as HTMLButtonElement;
    btn.setAttribute(TOKEN_ATTR, token!.value);
    btn.setAttribute(ACTION_ATTR, action.id);
    btn.click();
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(handle.allowed).toBe(1);
    expect(btn.hasAttribute(TOKEN_ATTR)).toBe(false);
    // replay: same attributes again, token already consumed
    btn.setAttribute(TOKEN_ATTR, token!.value);
    btn.setAttribute(ACTION_ATTR, action.id);
    btn.click();
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(handle.blocked).toBe(1);
  });

  it("refuses a token attached to a control for a different action id", async () => {
    const token = await gate.request({ id: "s1", kind: "submit_form", description: "submit" });
    const btn = document.getElementById("submit") as HTMLButtonElement;
    btn.setAttribute(TOKEN_ATTR, token!.value);
    btn.setAttribute(ACTION_ATTR, "s2");
    btn.click();
    expect(submitted).not.toHaveBeenCalled();
    expect(handle.blocked).toBe(1);
  });

  it("ignores tokens minted by a different gate instance", async () => {
    const rogue = new ConfirmGate({ confirmer: approve });
    const token = await rogue.request({ id: "s1", kind: "submit_form", description: "submit" });
    const btn = document.getElementById("submit") as HTMLButtonElement;
    btn.setAttribute(TOKEN_ATTR, token!.value);
    btn.setAttribute(ACTION_ATTR, "s1");
    btn.click();
    expect(submitted).not.toHaveBeenCalled();
    expect(handle.blocked).toBe(1);
  });

  it("uninstall restores the page", () => {
    handle.uninstall();
    click("submit");
    expect(submitted).toHaveBeenCalledTimes(1);
    handle = installSubmitGuard(document, gate, { trustedGraceMs: 0 }); // for afterEach
  });
});

describe("SubmitGuard trusted-click grace window", () => {
  it("allows a synthetic click the page forwards right after a human click outside our UI", () => {
    document.body.innerHTML = `<div id="__japWidget"><button id="ours" type="button">x</button></div>
      <button id="styled" type="button">Styled</button>
      <form id="f"><button id="real" type="submit">Submit</button></form>`;
    const submitted = vi.fn((e: Event) => {
      e.preventDefault();
    });
    document.getElementById("f")!.addEventListener("submit", submitted as unknown as EventListener);
    const gate = new ConfirmGate();
    const handle = installSubmitGuard(document, gate, { trustedGraceMs: 150 });
    const real = document.getElementById("real") as HTMLButtonElement;

    // Human click on our own widget grants no grace.
    const onOurs = new MouseEvent("click", { bubbles: true });
    Object.defineProperty(onOurs, "isTrusted", { value: true });
    document.getElementById("ours")!.dispatchEvent(onOurs);
    real.click();
    expect(submitted).not.toHaveBeenCalled();
    expect(handle.blocked).toBe(1);

    // Human click on the page's styled control: the forwarded .click() is allowed.
    const onStyled = new MouseEvent("click", { bubbles: true });
    Object.defineProperty(onStyled, "isTrusted", { value: true });
    document.getElementById("styled")!.dispatchEvent(onStyled);
    real.click();
    expect(submitted).toHaveBeenCalledTimes(1);
    handle.uninstall();
  });
});
