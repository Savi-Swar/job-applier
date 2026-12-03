import { describe, expect, it, vi } from "vitest";
import { ConfirmGate, GateRefusal, type Confirmer, type GatedAction } from "./gate.js";

const approve: Confirmer = (req) => ({ approved: true, actionId: req.actionId });
const deny: Confirmer = (req) => ({ approved: false, actionId: req.actionId });
const act = (id = "a1", kind: GatedAction["kind"] = "submit_form"): GatedAction => ({
  id,
  kind,
  description: `test ${id}`,
});

describe("ConfirmGate", () => {
  it("invariant 1: executor never runs when the confirmer denies", async () => {
    const gate = new ConfirmGate({ confirmer: deny });
    const exec = vi.fn();
    const token = await gate.request(act());
    expect(token).toBeNull();
    await expect(gate.perform(act(), token, exec)).rejects.toBeInstanceOf(GateRefusal);
    expect(exec).not.toHaveBeenCalled();
    expect(gate.summary()).toMatchObject({ denied: 1, blocked: 1, executed: 0 });
  });

  it("invariant 2: a throwing or hanging confirmer is a denial", async () => {
    const throwing = new ConfirmGate({
      confirmer: () => {
        throw new Error("UI crashed");
      },
    });
    expect(await throwing.request(act())).toBeNull();
    expect(throwing.audit.at(-1)?.reason).toMatch(/confirmer threw/);

    // A confirmer that never resolves: wrap in a timeout at the call site, as the UI does.
    const hanging = new ConfirmGate({
      confirmer: () =>
        Promise.race([
          new Promise<never>(() => undefined),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 5)),
        ]),
    });
    expect(await hanging.request(act())).toBeNull();
    const exec = vi.fn();
    await expect(hanging.perform(act(), null, exec)).rejects.toBeInstanceOf(GateRefusal);
    expect(exec).not.toHaveBeenCalled();
  });

  it("invariant 3: a token is single-use", async () => {
    const gate = new ConfirmGate({ confirmer: approve });
    const token = await gate.request(act());
    const exec = vi.fn(() => "done");
    await expect(gate.perform(act(), token, exec)).resolves.toBe("done");
    await expect(gate.perform(act(), token, exec)).rejects.toBeInstanceOf(GateRefusal);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(gate.summary()).toMatchObject({ approved: 1, executed: 1, blocked: 1 });
  });

  it("invariant 3b: a token spent by a failing executor cannot be retried", async () => {
    const gate = new ConfirmGate({ confirmer: approve });
    const token = await gate.request(act());
    const exec = vi.fn(() => {
      throw new Error("network");
    });
    await expect(gate.perform(act(), token, exec)).rejects.toThrow("network");
    await expect(gate.perform(act(), token, exec)).rejects.toBeInstanceOf(GateRefusal);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(gate.liveTokens).toBe(0);
  });

  it("invariant 4: a token for action X is refused for action Y of the same kind", async () => {
    const gate = new ConfirmGate({ confirmer: approve });
    const tokenX = await gate.request(act("x"));
    const exec = vi.fn();
    await expect(gate.perform(act("y"), tokenX, exec)).rejects.toThrow(/another action/);
    expect(exec).not.toHaveBeenCalled();
    // and the token is still valid for X (refusal did not consume it)
    await expect(gate.perform(act("x"), tokenX, exec)).resolves.toBeUndefined();
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it("invariant 5: a payload claiming confirmation is ignored", async () => {
    const gate = new ConfirmGate({ confirmer: deny });
    const exec = vi.fn();
    const sneaky: GatedAction = { ...act(), payload: { confirmed: true, approved: true, token: "yes" } };
    const fake = { value: "yes", actionId: "a1", issuedAt: Date.now() };
    await expect(gate.perform(sneaky, fake, exec)).rejects.toBeInstanceOf(GateRefusal);
    expect(exec).not.toHaveBeenCalled();
  });

  it("invariant 6: the default confirmer denies", async () => {
    const gate = new ConfirmGate();
    expect(await gate.request(act())).toBeNull();
    const exec = vi.fn();
    await expect(gate.perform(act(), null, exec)).rejects.toBeInstanceOf(GateRefusal);
    expect(exec).not.toHaveBeenCalled();
  });

  it("a decision echoing the wrong action id is a denial", async () => {
    const gate = new ConfirmGate({ confirmer: () => ({ approved: true, actionId: "someone-else" }) });
    expect(await gate.request(act())).toBeNull();
    expect(gate.audit.at(-1)?.reason).toMatch(/different action/);
  });

  it("invariant 11: reversible kinds are rejected by both request and perform", async () => {
    const gate = new ConfirmGate({ confirmer: approve });
    await expect(gate.request(act("f", "fill_text"))).rejects.toThrow(TypeError);
    await expect(gate.perform(act("f", "fill_text"), null, vi.fn())).rejects.toThrow(TypeError);
    expect(gate.audit).toHaveLength(0);
  });

  it("invariant 12: tokens expire", async () => {
    let now = 1_000;
    const gate = new ConfirmGate({ confirmer: approve, tokenTtlMs: 1_000, now: () => now });
    const token = await gate.request(act());
    expect(gate.liveTokens).toBe(1);
    now += 1_001;
    expect(gate.liveTokens).toBe(0);
    const exec = vi.fn();
    await expect(gate.perform(act(), token, exec)).rejects.toBeInstanceOf(GateRefusal);
    expect(exec).not.toHaveBeenCalled();
  });

  it("invariant 13: concurrent requests get distinct tokens that do not cross", async () => {
    const gate = new ConfirmGate({ confirmer: approve });
    const [t1, t2] = await Promise.all([gate.request(act("one")), gate.request(act("two"))]);
    expect(t1?.value).not.toBe(t2?.value);
    const exec = vi.fn();
    await expect(gate.perform(act("one"), t2, exec)).rejects.toBeInstanceOf(GateRefusal);
    await expect(gate.perform(act("two"), t1, exec)).rejects.toBeInstanceOf(GateRefusal);
    expect(exec).not.toHaveBeenCalled();
    await gate.perform(act("one"), t1, exec);
    await gate.perform(act("two"), t2, exec);
    expect(exec).toHaveBeenCalledTimes(2);
  });

  it("refuses a duplicate in-flight request for the same action id", async () => {
    let resolve!: (d: { approved: boolean; actionId: string }) => void;
    const gate = new ConfirmGate({ confirmer: () => new Promise((r) => (resolve = r)) });
    const p1 = gate.request(act());
    const p2 = gate.request(act());
    expect(await p2).toBeNull();
    resolve({ approved: true, actionId: "a1" });
    expect(await p1).not.toBeNull();
  });

  it("tokens are frozen and the audit log is a copy", async () => {
    const gate = new ConfirmGate({ confirmer: approve });
    const token = await gate.request(act());
    expect(Object.isFrozen(token)).toBe(true);
    const audit = gate.audit;
    (audit as unknown as { decision: string }[])[0]!.decision = "executed";
    expect(gate.audit[0]?.decision).toBe("approved");
  });

  it("peek and consume: consume succeeds exactly once", async () => {
    const gate = new ConfirmGate({ confirmer: approve });
    const token = await gate.request(act());
    expect(gate.peek(token!.value, "a1")).toBe(true);
    expect(gate.peek(token!.value, "zz")).toBe(false);
    expect(gate.consume(token!.value, "a1")).toBe(true);
    expect(gate.consume(token!.value, "a1")).toBe(false);
    expect(gate.peek(token!.value, "a1")).toBe(false);
  });
});

describe("ConfirmGate.perform and consume", () => {
  it("lets the guard consume the executing token exactly once, and not after the executor returns", async () => {
    const gate = new ConfirmGate({ confirmer: approve });
    const token = await gate.request(act());
    let during: boolean[] = [];
    await gate.perform(act(), token, (_a, t) => {
      during = [gate.consume(t.value, "a1"), gate.consume(t.value, "a1")];
    });
    expect(during).toEqual([true, false]);
    expect(gate.consume(token!.value, "a1")).toBe(false);
  });

  it("an executor that never activates the DOM leaves no usable token behind", async () => {
    const gate = new ConfirmGate({ confirmer: approve });
    const token = await gate.request(act());
    await gate.perform(act(), token, () => undefined);
    expect(gate.consume(token!.value, "a1")).toBe(false);
    expect(gate.liveTokens).toBe(0);
  });
});
