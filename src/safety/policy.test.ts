import { describe, expect, it } from "vitest";
import {
  ACTION_KINDS,
  IRREVERSIBLE,
  OFF_DEVICE,
  classify,
  isActionKind,
  isSubmitLike,
  submitControlFor,
} from "./policy.js";

describe("action policy", () => {
  it("lists exactly the irreversible kinds from DESIGN.md section 3.2", () => {
    expect([...IRREVERSIBLE].sort()).toEqual(
      ["create_account", "delete_user_data", "grant_oauth", "payment", "send_message", "submit_form"].sort(),
    );
  });

  it("classifies every kind into exactly one class", () => {
    for (const k of ACTION_KINDS) {
      const c = classify(k);
      expect(["irreversible", "off_device", "reversible"]).toContain(c);
      expect(IRREVERSIBLE.has(k) && OFF_DEVICE.has(k)).toBe(false);
    }
    expect(classify("submit_form")).toBe("irreversible");
    expect(classify("attach_file")).toBe("off_device");
    expect(classify("fill_text")).toBe("reversible");
  });

  it("invariant 7: the irreversible set cannot be widened or narrowed at runtime", () => {
    const before = [...IRREVERSIBLE];
    expect(() => (IRREVERSIBLE as Set<string>).add("fill_text")).toThrow(TypeError);
    expect(() => (IRREVERSIBLE as Set<string>).delete("submit_form")).toThrow(TypeError);
    expect(() => (IRREVERSIBLE as Set<string>).clear()).toThrow(TypeError);
    expect(Object.isFrozen(IRREVERSIBLE)).toBe(true);
    expect([...IRREVERSIBLE]).toEqual(before);
    expect(IRREVERSIBLE.has("submit_form")).toBe(true);
    expect(IRREVERSIBLE.has("fill_text" as never)).toBe(false);
  });

  it("rejects unknown kinds", () => {
    expect(isActionKind("submit_form")).toBe(true);
    expect(isActionKind("launch_missiles")).toBe(false);
    expect(isActionKind(42)).toBe(false);
  });
});

describe("isSubmitLike", () => {
  const el = (html: string): Element => {
    document.body.innerHTML = html;
    return document.body.querySelector("[data-t]") as Element;
  };

  it("recognises explicit submit controls", () => {
    expect(isSubmitLike(el('<form><input data-t type="submit"></form>'))).toBe(true);
    expect(isSubmitLike(el('<form><button data-t type="submit">Go</button></form>'))).toBe(true);
    expect(isSubmitLike(el('<form><input data-t type="image" alt="send"></form>'))).toBe(true);
  });

  it("treats a type-less button inside a form as submit (HTML default)", () => {
    expect(isSubmitLike(el("<form><button data-t>Next</button></form>"))).toBe(true);
    expect(isSubmitLike(el("<div><button data-t>Next</button></div>"))).toBe(false);
  });

  it("recognises submit-worded buttons outside forms", () => {
    expect(isSubmitLike(el('<button data-t type="button">Submit application</button>'))).toBe(true);
    expect(isSubmitLike(el('<div data-t role="button">Apply now</div>'))).toBe(true);
    expect(isSubmitLike(el('<a data-t href="#">Submit</a>'))).toBe(true);
  });

  it("treats adjacent-task action buttons (book, pay, renew, order) as submit-like", () => {
    expect(isSubmitLike(el('<button data-t type="button">Confirm booking</button>'))).toBe(true);
    expect(isSubmitLike(el('<button data-t type="button">Renew and pay $49</button>'))).toBe(true);
    expect(isSubmitLike(el('<div data-t role="button">Place order</div>'))).toBe(true);
    expect(isSubmitLike(el('<a data-t href="#">Checkout</a>'))).toBe(true);
    expect(isSubmitLike(el('<button data-t type="button">Cancel</button>'))).toBe(false);
    expect(isSubmitLike(el('<button data-t type="button">Add another</button>'))).toBe(false);
  });

  it("treats menu-opening buttons as non-submit even without a type", () => {
    expect(isSubmitLike(el('<form><button data-t aria-haspopup="listbox">Select one</button></form>'))).toBe(
      false,
    );
    expect(isSubmitLike(el('<form><button data-t aria-expanded="false">Country</button></form>'))).toBe(
      false,
    );
    expect(isSubmitLike(el('<form><button data-t role="switch">Remote</button></form>'))).toBe(false);
  });

  it("leaves ordinary controls alone", () => {
    expect(isSubmitLike(el('<button data-t type="button">Add another education</button>'))).toBe(false);
    expect(isSubmitLike(el('<form><button data-t type="button">Yes</button></form>'))).toBe(false);
    expect(isSubmitLike(el('<input data-t type="text">'))).toBe(false);
    expect(isSubmitLike(el('<a data-t href="#">Privacy policy</a>'))).toBe(false);
    expect(isSubmitLike(null)).toBe(false);
  });

  it("finds the submit control from a nested target", () => {
    document.body.innerHTML = '<form><button type="submit"><span id="inner">Submit</span></button></form>';
    const inner = document.getElementById("inner");
    expect(submitControlFor(inner)?.tagName).toBe("BUTTON");
    expect(submitControlFor(document.body)).toBeNull();
    expect(submitControlFor(null)).toBeNull();
  });
});
