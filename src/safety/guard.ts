/**
 * SubmitGuard: defense in depth below the ConfirmGate. Capture-phase listeners
 * stop any script-initiated activation of a submit control that does not carry
 * a live gate token. Human (isTrusted) events are never touched.
 * See DESIGN.md section 3.3.
 */
import type { ConfirmGate } from "./gate.js";
import { submitControlFor } from "./policy.js";

export const TOKEN_ATTR = "data-jap-token";
export const ACTION_ATTR = "data-jap-action";

export interface GuardOptions {
  /**
   * Some pages forward a human click on a styled control to the real submit
   * button with `.click()`, which yields an untrusted event. A synthetic event
   * within this many ms of a trusted click OUTSIDE our own UI is treated as
   * human-caused. 0 disables the grace window. Default 150.
   */
  trustedGraceMs?: number;
  /** Elements whose subtree is our own UI; trusted clicks there grant no grace. */
  ownUiIds?: readonly string[];
}

export interface GuardHandle {
  uninstall(): void;
  /** How many ungated synthetic events were stopped. */
  readonly blocked: number;
  /** How many gated synthetic events were let through. */
  readonly allowed: number;
}

/** Describe an element for the audit log without leaking field values. */
function describe(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const text = el.textContent.trim().replace(/\s+/g, " ").slice(0, 40);
  const id = el.id ? `#${el.id}` : "";
  return `${tag}${id}${text ? ` "${text}"` : ""}`;
}

/**
 * Install on a document. `gate` is consulted for tokens; a synthetic event is
 * allowed only if the control carries data-jap-token / data-jap-action that the
 * gate recognises, in which case the token is consumed.
 */
export function installSubmitGuard(doc: Document, gate: ConfirmGate, opts: GuardOptions = {}): GuardHandle {
  let blocked = 0;
  let allowed = 0;
  const grace = opts.trustedGraceMs ?? 150;
  const ownUi = opts.ownUiIds ?? ["__japWidget", "__japReview"];
  let lastHumanClickAt = -Infinity;
  /** A control whose click we just allowed (human or gated); the submit event it causes may pass once. */
  let pendingPass: Element | null = null;

  const insideOwnUi = (t: EventTarget | null): boolean =>
    t instanceof Element && ownUi.some((id) => t.closest(`#${id}`));

  const check = (ev: Event, control: Element, what: string): void => {
    if (ev.isTrusted) {
      pendingPass = control; // a human did this; the submit it triggers is theirs too
      return;
    }
    if (what === "submit" && pendingPass && (control === pendingPass || control.contains(pendingPass))) {
      pendingPass = null; // the submit event caused by a click we already allowed
      return;
    }
    if (grace > 0 && performance.now() - lastHumanClickAt <= grace) {
      pendingPass = control;
      return; // page forwarding a human click
    }
    const token = control.getAttribute(TOKEN_ATTR);
    const actionId = control.getAttribute(ACTION_ATTR);
    if (token && actionId && gate.consume(token, actionId)) {
      allowed++;
      control.removeAttribute(TOKEN_ATTR);
      control.removeAttribute(ACTION_ATTR);
      pendingPass = control;
      return;
    }
    pendingPass = null;
    blocked++;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    gate.recordBlocked(
      { id: `guard-${String(blocked)}`, kind: "submit_form", description: describe(control) },
      `ungated synthetic ${what}`,
    );
  };

  const onClick = (ev: Event): void => {
    if (insideOwnUi(ev.target)) return; // our widget and review panel police their own clicks
    if (ev.isTrusted) lastHumanClickAt = performance.now();
    const control = submitControlFor(ev.target);
    if (control) check(ev, control, "click");
  };
  const onSubmit = (ev: Event): void => {
    const form = ev.target instanceof Element ? ev.target : null;
    if (!form) return;
    // A trusted submit event (user pressed Enter or clicked) passes. A synthetic
    // one needs the token on the form itself or on its submitter.
    const submitter = (ev as SubmitEvent).submitter ?? null;
    check(ev, submitter ?? form, "submit");
  };

  doc.addEventListener("click", onClick, true);
  doc.addEventListener("submit", onSubmit, true);

  // form.submit() fires no submit event at all, so it must be wrapped in this world.
  const win = doc.defaultView;
  const proto = win?.HTMLFormElement.prototype;
  // Intentionally unbound: these are re-invoked with .call(this) below.
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const originalSubmit = proto?.submit;
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const originalRequestSubmit = proto?.requestSubmit;
  if (proto && originalSubmit && originalRequestSubmit) {
    proto.submit = function guardedSubmit(this: HTMLFormElement): void {
      const token = this.getAttribute(TOKEN_ATTR);
      const actionId = this.getAttribute(ACTION_ATTR);
      if (token && actionId && gate.consume(token, actionId)) {
        allowed++;
        this.removeAttribute(TOKEN_ATTR);
        this.removeAttribute(ACTION_ATTR);
        originalSubmit.call(this);
        return;
      }
      blocked++;
      gate.recordBlocked(
        { id: `guard-${String(blocked)}`, kind: "submit_form", description: describe(this) },
        "ungated form.submit()",
      );
    };
    // requestSubmit does fire a submit event, which onSubmit handles; keep the
    // wrapper so a token on the form is honoured even when no submitter is given.
    proto.requestSubmit = function guardedRequestSubmit(
      this: HTMLFormElement,
      submitter?: HTMLElement | null,
    ): void {
      originalRequestSubmit.call(this, submitter ?? undefined);
    };
  }

  return {
    uninstall() {
      doc.removeEventListener("click", onClick, true);
      doc.removeEventListener("submit", onSubmit, true);
      if (proto && originalSubmit && originalRequestSubmit) {
        proto.submit = originalSubmit;
        proto.requestSubmit = originalRequestSubmit;
      }
    },
    get blocked() {
      return blocked;
    },
    get allowed() {
      return allowed;
    },
  };
}
