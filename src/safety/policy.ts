/**
 * Action classification. This table is the single source of truth for which
 * actions are irreversible (Class A), transmit personal data off-device before
 * submission (Class B), or are reversible (Class C). See DESIGN.md section 3.2.
 *
 * The sets are frozen. There is deliberately no runtime API to reclassify.
 */

export const ACTION_KINDS = [
  // Class A: irreversible
  "submit_form",
  "send_message",
  "create_account",
  "payment",
  "delete_user_data",
  "grant_oauth",
  // Class B: off-device before submission
  "attach_file",
  "persist_step",
  "llm_call",
  // Class C: reversible
  "fill_text",
  "fill_number",
  "select_option",
  "choose_radio",
  "set_checkbox",
  "open_dropdown",
  "pick_option",
  "add_tag",
  "expand_section",
  "draft_answer",
  "highlight",
  "scroll_to",
  "read_page",
] as const;

export type ActionKind = (typeof ACTION_KINDS)[number];

export type ActionClass = "irreversible" | "off_device" | "reversible";

const freezeSet = <T>(items: readonly T[]): ReadonlySet<T> => {
  const s = new Set<T>(items);
  // Neutralise the mutators so a stray `.add` throws instead of silently widening policy.
  const throwing = (): never => {
    throw new TypeError("Action policy is immutable");
  };
  Object.defineProperties(s, {
    add: { value: throwing, writable: false, configurable: false },
    delete: { value: throwing, writable: false, configurable: false },
    clear: { value: throwing, writable: false, configurable: false },
  });
  return Object.freeze(s);
};

export const IRREVERSIBLE: ReadonlySet<ActionKind> = freezeSet([
  "submit_form",
  "send_message",
  "create_account",
  "payment",
  "delete_user_data",
  "grant_oauth",
]);

export const OFF_DEVICE: ReadonlySet<ActionKind> = freezeSet(["attach_file", "persist_step", "llm_call"]);

export function classify(kind: ActionKind): ActionClass {
  if (IRREVERSIBLE.has(kind)) return "irreversible";
  if (OFF_DEVICE.has(kind)) return "off_device";
  return "reversible";
}

export function isActionKind(x: unknown): x is ActionKind {
  return typeof x === "string" && (ACTION_KINDS as readonly string[]).includes(x);
}

/**
 * Button text that means "do the irreversible thing": send an application, and
 * for adjacent web tasks, pay, order, book or renew.
 */
const SUBMIT_TEXT =
  /\b(submit|apply now|send application|send my application|finish|complete application|^apply$|pay now|place (my |your |the )?order|complete (purchase|booking|order|payment)|check ?out|confirm (booking|appointment|order|purchase|payment|reservation)|book now|renew( now| and pay| membership)?)\b/i;

/**
 * Would activating this element submit a form or an application?
 * Implements the heuristics in DESIGN.md section 3.2 (submit_form row).
 */
export function isSubmitLike(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  const type = (el.getAttribute("type") ?? "").toLowerCase();
  if (tag === "input" && (type === "submit" || type === "image")) return true;
  if (tag === "button") {
    if (type === "submit") return true;
    // Buttons that open a menu, toggle, or switch tabs never submit, whatever their type.
    if (el.hasAttribute("aria-haspopup") || el.hasAttribute("aria-expanded")) return false;
    const r = el.getAttribute("role");
    if (r === "combobox" || r === "switch" || r === "tab" || r === "menuitem" || r === "option") return false;
    // Per the HTML spec a <button> without a type inside a form submits it.
    if (type === "" && el.closest("form")) return true;
    return SUBMIT_TEXT.test(el.textContent.trim().replace(/\s+/g, " "));
  }
  // role="button" divs and anchors styled as the submit control
  const role = el.getAttribute("role");
  if (role === "button" || tag === "a") {
    return SUBMIT_TEXT.test(el.textContent.trim().replace(/\s+/g, " "));
  }
  return false;
}

/** Walk up from an event target to the nearest control that would submit. */
export function submitControlFor(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  let el: Element | null = target;
  for (let i = 0; i < 6 && el; i++) {
    if (isSubmitLike(el)) return el;
    el = el.parentElement;
  }
  return null;
}
