/**
 * The one irreversible action the product performs: submitting the application.
 * Finds the page's submit control, asks the gate (review panel) for confirmation,
 * then activates the control with a gate token so the SubmitGuard lets it through.
 */
import { ConfirmGate, GateRefusal, type GatedAction } from "./gate.js";
import { installSubmitGuard, type GuardHandle, type GuardOptions } from "./guard.js";
import { ACTION_ATTR, TOKEN_ATTR } from "./guard.js";
import { isSubmitLike } from "./policy.js";
import { createReviewConfirmer, type ReviewEntry, type ReviewHooks } from "./review.js";

export interface SubmitOutcome {
  status: "submitted" | "declined" | "no_control" | "refused";
  control?: string;
  detail?: string;
}

function visible(el: Element): boolean {
  if (el.hasAttribute("hidden")) return false;
  const st = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (st && (st.visibility === "hidden" || st.display === "none" || st.opacity === "0")) return false;
  const r = el.getBoundingClientRect();
  // A DOM without layout (unit tests) reports an all-zero rect; trust computed style there.
  if (r.width === 0 && r.height === 0 && r.top === 0 && r.left === 0) return true;
  return r.width >= 4 && r.height >= 4;
}

/** Pick the control most likely to submit the application. Prefers explicit submit text. */
export function findSubmitControl(doc: Document, near?: Element | null): HTMLElement | null {
  const scope: ParentNode = near?.closest("form") ?? doc;
  const candidates = [
    ...scope.querySelectorAll<HTMLElement>('button, input[type="submit"], [role="button"], a'),
  ].filter((el) => isSubmitLike(el) && visible(el) && !(el as HTMLButtonElement).disabled);
  if (!candidates.length) return null;
  const score = (el: HTMLElement): number => {
    const t = (el.textContent || (el as HTMLInputElement).value || "").trim().toLowerCase();
    if (/submit application|send application|submit my application/.test(t)) return 4;
    if (
      /^submit$|^apply$|apply now|finish|complete application|confirm (booking|appointment|order|payment)|pay now|place order|renew/.test(
        t,
      )
    )
      return 3;
    if (t.includes("submit")) return 2;
    return 1;
  };
  return candidates.sort((a, b) => score(b) - score(a))[0] ?? null;
}

let seq = 0;

/**
 * Review-and-submit flow against an existing gate whose confirmer is the review
 * panel. `doc` is the page, `entries` what the agent filled. Resolves with what
 * happened; never throws for a user decline.
 */
export async function reviewAndSubmit(
  doc: Document,
  gate: ConfirmGate,
  near?: Element | null,
): Promise<SubmitOutcome> {
  const control = findSubmitControl(doc, near);
  if (!control)
    return { status: "no_control", detail: "No submit button found on this page. Submit it yourself." };

  const action: GatedAction = {
    id: `submit-${String(++seq)}-${String(Date.now())}`,
    kind: "submit_form",
    description: `Submit application via ${control.tagName.toLowerCase()} "${control.textContent.trim().slice(0, 40)}"`,
  };
  const token = await gate.request(action);
  if (!token) return { status: "declined", control: action.description };

  try {
    await gate.perform(action, token, (a, t) => {
      control.setAttribute(TOKEN_ATTR, t.value);
      control.setAttribute(ACTION_ATTR, a.id);
      control.click();
    });
    return { status: "submitted", control: action.description };
  } catch (e) {
    if (e instanceof GateRefusal)
      return { status: "refused", control: action.description, detail: e.message };
    throw e;
  }
}

export interface SafetyRuntime {
  gate: ConfirmGate;
  guard: GuardHandle;
  /** Open the review panel for these entries; submit only on a trusted click. */
  reviewAndSubmit(
    entries: readonly ReviewEntry[],
    hooks?: ReviewHooks & { near?: Element | null },
  ): Promise<SubmitOutcome>;
}

/**
 * Wire one gate (confirmer = review panel) and one guard to a document. This is
 * what the content script gets; the gate's confirmer is fixed at construction so
 * no later code can swap in an auto-approver.
 */
export function createSafetyRuntime(doc: Document, guardOpts: GuardOptions = {}): SafetyRuntime {
  const pending: { entries: readonly ReviewEntry[]; hooks: ReviewHooks } = { entries: [], hooks: {} };
  const gate = new ConfirmGate({
    confirmer: createReviewConfirmer(doc, () => pending.entries, {
      onUndoAll: () => pending.hooks.onUndoAll?.(),
      onClose: () => pending.hooks.onClose?.(),
    }),
  });
  const guard = installSubmitGuard(doc, gate, guardOpts);
  return {
    gate,
    guard,
    reviewAndSubmit(entries, hooks = {}) {
      pending.entries = entries;
      pending.hooks = hooks;
      return reviewAndSubmit(doc, gate, hooks.near);
    },
  };
}
