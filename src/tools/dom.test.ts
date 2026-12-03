import { beforeEach, describe, expect, it } from "vitest";
import { ConfirmGate } from "../safety/gate.js";
import { findOption, registerDomExecutors } from "./dom.js";
import { ActionLog, executeAction } from "./executor.js";
import { ActionRegistry } from "./registry.js";

const target = (selector: string, label = selector) => ({ selector, label });

describe("DOM executors", () => {
  let reg: ActionRegistry;
  let log: ActionLog;
  beforeEach(() => {
    document.body.innerHTML = `
      <input id="t" value="old">
      <input id="n" type="number">
      <textarea id="ta"></textarea>
      <select id="s"><option value="">Pick</option><option value="1">Pennsylvania</option><option value="2">Decline to self-identify</option></select>
      <select id="abbr"><option value="">Pick</option><option value="PA">PA</option></select>
      <input type="radio" name="g" id="r1" value="Yes"><input type="radio" name="g" id="r2" value="No" checked>
      <input type="checkbox" id="c">
      <input type="file" id="f">
      <input type="submit" id="sub">`;
    reg = new ActionRegistry(new ConfirmGate());
    registerDomExecutors(reg, (id) =>
      Promise.resolve(id === "r1" ? new File(["%PDF"], "cv.pdf", { type: "application/pdf" }) : null),
    );
    log = new ActionLog();
  });
  const run = (input: unknown) => executeAction(reg, log, input, { document });

  it("fills text and undoes it", async () => {
    const e = await run({
      id: "1",
      kind: "fill_text",
      target: target("#t"),
      value: "Ada",
      source: "profile",
    });
    expect(e.ok).toBe(true);
    expect((document.getElementById("t") as HTMLInputElement).value).toBe("Ada");
    expect(log.undoAll()).toBe(1);
    expect((document.getElementById("t") as HTMLInputElement).value).toBe("old");
  });

  it("refuses to fill_text a submit, checkbox or missing element", async () => {
    expect(
      (await run({ id: "1", kind: "fill_text", target: target("#sub"), value: "x", source: "profile" })).ok,
    ).toBe(false);
    expect(
      (await run({ id: "2", kind: "fill_text", target: target("#c"), value: "x", source: "profile" })).ok,
    ).toBe(false);
    expect(
      (await run({ id: "3", kind: "fill_text", target: target("#nope"), value: "x", source: "profile" })).ok,
    ).toBe(false);
    expect(
      (await run({ id: "4", kind: "fill_text", target: target("<<bad"), value: "x", source: "profile" })).ok,
    ).toBe(false);
  });

  it("selects by text, by state abbreviation, and by decline wording", async () => {
    expect(
      (
        await run({
          id: "1",
          kind: "select_option",
          target: target("#s"),
          option: "Pennsylvania",
          source: "profile",
        })
      ).ok,
    ).toBe(true);
    expect((document.getElementById("s") as HTMLSelectElement).value).toBe("1");
    expect(
      (
        await run({
          id: "2",
          kind: "select_option",
          target: target("#abbr"),
          option: "Pennsylvania",
          source: "profile",
        })
      ).ok,
    ).toBe(true);
    expect((document.getElementById("abbr") as HTMLSelectElement).value).toBe("PA");
    const d = await run({
      id: "3",
      kind: "select_option",
      target: target("#s"),
      option: "I prefer not to answer",
      source: "profile",
    });
    expect(d.ok).toBe(true);
    expect((document.getElementById("s") as HTMLSelectElement).value).toBe("2");
    expect(
      (await run({ id: "4", kind: "select_option", target: target("#s"), option: "Mars", source: "profile" }))
        .ok,
    ).toBe(false);
    expect(findOption(document.getElementById("s") as HTMLSelectElement, "penn")?.value).toBe("1");
  });

  it("chooses a radio and restores the previous choice on undo", async () => {
    const e = await run({
      id: "1",
      kind: "choose_radio",
      target: target("#r1"),
      optionLabel: "Yes",
      source: "profile",
    });
    expect(e.ok).toBe(true);
    expect((document.getElementById("r1") as HTMLInputElement).checked).toBe(true);
    log.undoAll();
    expect((document.getElementById("r1") as HTMLInputElement).checked).toBe(false);
    expect((document.getElementById("r2") as HTMLInputElement).checked).toBe(true);
    expect(
      (
        await run({
          id: "2",
          kind: "choose_radio",
          target: target("#t"),
          optionLabel: "Yes",
          source: "profile",
        })
      ).ok,
    ).toBe(false);
  });

  it("attaches a resolved file and refuses unknown ids", async () => {
    const e = await run({ id: "1", kind: "attach_file", target: target("#f"), fileId: "r1" });
    expect(e.ok).toBe(true);
    expect((document.getElementById("f") as HTMLInputElement).files?.[0]?.name).toBe("cv.pdf");
    expect((await run({ id: "2", kind: "attach_file", target: target("#f"), fileId: "zz" })).ok).toBe(false);
    expect((await run({ id: "3", kind: "attach_file", target: target("#t"), fileId: "r1" })).ok).toBe(false);
  });

  it("fill_number and set_checkbox round-trip", async () => {
    expect(
      (await run({ id: "1", kind: "fill_number", target: target("#n"), value: 3, source: "profile" })).ok,
    ).toBe(true);
    expect((document.getElementById("n") as HTMLInputElement).value).toBe("3");
    expect(
      (await run({ id: "2", kind: "set_checkbox", target: target("#c"), checked: true, source: "user" })).ok,
    ).toBe(true);
    expect((document.getElementById("c") as HTMLInputElement).checked).toBe(true);
    log.undoAll();
    expect((document.getElementById("c") as HTMLInputElement).checked).toBe(false);
  });

  it("every action is in the log with validation failures recorded", async () => {
    await run({ id: "1", kind: "fill_text", target: target("#t"), value: "Ada", source: "profile" });
    await run({ id: "2", kind: "nonsense" });
    expect(log.entries).toHaveLength(2);
    expect(log.entries[1]?.ok).toBe(false);
    expect(log.entries[1]?.detail).toMatch(/Invalid action/);
  });
});
