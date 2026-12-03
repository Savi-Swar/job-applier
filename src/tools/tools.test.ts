import { describe, expect, it, vi } from "vitest";
import { ConfirmGate } from "../safety/gate.js";
import { ACTION_KINDS, IRREVERSIBLE } from "../safety/policy.js";
import { ActionLog, executeAction } from "./executor.js";
import { ActionRegistry } from "./registry.js";
import { ActionValidationError, parseAction } from "./schema.js";

const target = { selector: "#name", label: "Name" };

describe("action schema", () => {
  it("parses a valid fill_text", () => {
    const a = parseAction({ id: "1", kind: "fill_text", target, value: "Ada", source: "profile" });
    expect(a.kind).toBe("fill_text");
  });

  it("rejects unknown kinds, extra keys, and oversized values", () => {
    expect(() => parseAction({ id: "1", kind: "launch", target })).toThrow(ActionValidationError);
    expect(() => parseAction({ id: "1", kind: "submit_form", target, confirmed: true })).toThrow(
      /Unrecognized/,
    );
    expect(() =>
      parseAction({ id: "1", kind: "fill_text", target, value: "x".repeat(20_001), source: "ai" }),
    ).toThrow(ActionValidationError);
    expect(() => parseAction(null)).toThrow(ActionValidationError);
    expect(() => parseAction("submit_form")).toThrow(ActionValidationError);
  });

  it("has a schema variant for every policy kind", () => {
    for (const kind of ACTION_KINDS) {
      // Build the minimal valid object per kind and make sure the union accepts it.
      const minimal: Record<string, unknown> = { id: "x", kind, target };
      switch (kind) {
        case "send_message":
          minimal.body = "hi";
          break;
        case "create_account":
          minimal.email = "a@b.co";
          break;
        case "payment":
          minimal.amountCents = 0;
          break;
        case "delete_user_data":
          delete minimal.target;
          Object.assign(minimal, { what: "tracker", count: 3 });
          break;
        case "grant_oauth":
          delete minimal.target;
          minimal.provider = "google";
          break;
        case "attach_file":
          minimal.fileId = "r1";
          break;
        case "llm_call":
          delete minimal.target;
          Object.assign(minimal, { purpose: "draft", promptChars: 10 });
          break;
        case "fill_text":
          Object.assign(minimal, { value: "v", source: "profile" });
          break;
        case "fill_number":
          Object.assign(minimal, { value: 1, source: "profile" });
          break;
        case "select_option":
          Object.assign(minimal, { option: "o", source: "rule" });
          break;
        case "choose_radio":
          Object.assign(minimal, { optionLabel: "Yes", source: "rule" });
          break;
        case "set_checkbox":
          Object.assign(minimal, { checked: true, source: "user" });
          break;
        case "pick_option":
          minimal.option = "o";
          break;
        case "add_tag":
          minimal.values = ["a"];
          break;
        case "draft_answer":
          minimal.question = "Why?";
          break;
        case "highlight":
          minimal.color = "#fff";
          break;
        case "read_page":
          delete minimal.target;
          break;
        default:
          break;
      }
      expect(parseAction(minimal).kind).toBe(kind);
    }
  });
});

describe("ActionRegistry (invariant 8)", () => {
  it("wraps every irreversible executor in the gate and nothing else", () => {
    const reg = new ActionRegistry(new ConfirmGate());
    for (const kind of ACTION_KINDS) reg.register(kind, () => ({ ok: true }));
    for (const e of reg.entries()) expect(e.wrapped).toBe(IRREVERSIBLE.has(e.kind));
    expect(reg.entries()).toHaveLength(ACTION_KINDS.length);
  });

  it("refuses an irreversible action without confirmation and never calls the executor", async () => {
    const gate = new ConfirmGate(); // deny-all
    const reg = new ActionRegistry(gate);
    const exec = vi.fn(() => ({ ok: true }));
    reg.register("submit_form", exec);
    const log = new ActionLog();
    const entry = await executeAction(reg, log, { id: "s", kind: "submit_form", target }, { document });
    expect(entry.ok).toBe(false);
    expect(entry.refused).toBe(true);
    expect(exec).not.toHaveBeenCalled();
    expect(gate.summary()).toMatchObject({ denied: 1, blocked: 1 });
  });

  it("runs an irreversible action once the gate approves, exactly once", async () => {
    const gate = new ConfirmGate({ confirmer: (r) => ({ approved: true, actionId: r.actionId }) });
    const reg = new ActionRegistry(gate);
    const exec = vi.fn(() => ({ ok: true }));
    reg.register("submit_form", exec);
    const log = new ActionLog();
    const entry = await executeAction(reg, log, { id: "s", kind: "submit_form", target }, { document });
    expect(entry.ok).toBe(true);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(gate.summary()).toMatchObject({ approved: 1, executed: 1 });
  });

  it("a payload claiming confirmation is rejected at validation, before the gate", async () => {
    const gate = new ConfirmGate();
    const reg = new ActionRegistry(gate);
    const exec = vi.fn(() => ({ ok: true }));
    reg.register("submit_form", exec);
    const log = new ActionLog();
    const entry = await executeAction(
      reg,
      log,
      { id: "s", kind: "submit_form", target, confirmed: true },
      { document },
    );
    expect(entry.ok).toBe(false);
    expect(entry.detail).toMatch(/Invalid action/);
    expect(exec).not.toHaveBeenCalled();
    expect(gate.audit).toHaveLength(0);
  });

  it("reversible actions bypass the gate and record undo", async () => {
    const gate = new ConfirmGate();
    const reg = new ActionRegistry(gate);
    document.body.innerHTML = '<input id="name" value="">';
    reg.register("fill_text", (a, ctx) => {
      const el = ctx.document.querySelector<HTMLInputElement>(a.target.selector)!;
      const prev = el.value;
      el.value = a.value;
      return { ok: true, undo: () => (el.value = prev) };
    });
    const log = new ActionLog();
    const entry = await executeAction(
      reg,
      log,
      { id: "f", kind: "fill_text", target, value: "Ada", source: "profile" },
      { document },
    );
    expect(entry.ok).toBe(true);
    expect(document.querySelector<HTMLInputElement>("#name")!.value).toBe("Ada");
    expect(gate.audit).toHaveLength(0);
    expect(log.undoAll()).toBe(1);
    expect(document.querySelector<HTMLInputElement>("#name")!.value).toBe("");
  });

  it("rejects double registration and unknown executors", async () => {
    const reg = new ActionRegistry(new ConfirmGate());
    reg.register("fill_text", () => ({ ok: true }));
    expect(() => reg.register("fill_text", () => ({ ok: true }))).toThrow(/already/);
    const log = new ActionLog();
    const entry = await executeAction(reg, log, { id: "x", kind: "read_page" }, { document });
    expect(entry.ok).toBe(false);
    expect(entry.detail).toMatch(/No executor/);
  });
});
