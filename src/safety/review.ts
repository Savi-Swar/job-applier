/**
 * Review-before-send panel. Renders every value the agent set, flags AI drafts,
 * and acts as the gate's Confirmer: it resolves "approved" only from a trusted
 * click on its Submit button. See DESIGN.md section 3.1 principle 4.
 */
import type { ConfirmDecision, ConfirmRequest, Confirmer } from "./gate.js";

export type EntrySource = "profile" | "rule" | "answer" | "ai" | "file" | "user";

export interface ReviewEntry {
  label: string;
  value: string;
  source: EntrySource;
}

export interface ReviewHooks {
  onUndoAll?: () => void;
  onClose?: () => void;
}

export const REVIEW_ID = "__japReview";

const esc = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

const SOURCE_LABEL: Record<EntrySource, string> = {
  profile: "profile",
  rule: "stock answer",
  answer: "stock answer",
  ai: "AI draft — review",
  file: "file",
  user: "you",
};

function render(doc: Document, req: ConfirmRequest, entries: readonly ReviewEntry[]): HTMLElement {
  doc.getElementById(REVIEW_ID)?.remove();
  const root = doc.createElement("div");
  root.id = REVIEW_ID;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Review before submitting");
  root.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;background:rgba(10,14,22,.55);display:flex;align-items:center;justify-content:center;" +
    "font:14px/1.4 -apple-system,system-ui,sans-serif;color:#111";
  const ai = entries.filter((e) => e.source === "ai").length;
  const rows = entries
    .map(
      (e) =>
        `<tr data-source="${esc(e.source)}"><td style="padding:6px 8px;color:#555;white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis">${esc(e.label)}</td>` +
        `<td style="padding:6px 8px;word-break:break-word">${esc(e.value.length > 400 ? e.value.slice(0, 400) + "…" : e.value)}</td>` +
        `<td style="padding:6px 8px;white-space:nowrap;color:${e.source === "ai" ? "#b45f06" : "#1b7f45"}">${SOURCE_LABEL[e.source]}</td></tr>`,
    )
    .join("");
  root.innerHTML =
    `<div style="background:#fff;border-radius:14px;width:min(760px,94vw);max-height:88vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.4)">` +
    `<div style="padding:16px 20px 8px"><h2 style="margin:0 0 4px;font-size:17px">Review before submitting</h2>` +
    `<p style="margin:0;color:#555">${entries.length} value${entries.length === 1 ? "" : "s"} will be sent` +
    (ai ? `, <b style="color:#b45f06">${ai} AI draft${ai === 1 ? "" : "s"}</b> to read first` : "") +
    `. Nothing is sent until you click Submit. This cannot be undone after that.</p></div>` +
    `<div style="overflow:auto;padding:0 12px"><table style="width:100%;border-collapse:collapse;font-size:13px">${rows}</table></div>` +
    `<div style="display:flex;gap:8px;padding:14px 20px;border-top:1px solid #eee;justify-content:flex-end">` +
    `<button data-act="undo" style="background:#f1f3f7;border:0;border-radius:8px;padding:9px 14px;cursor:pointer">↩ Undo all fills</button>` +
    `<button data-act="close" style="background:#f1f3f7;border:0;border-radius:8px;padding:9px 14px;cursor:pointer">Close, don't submit</button>` +
    `<button data-act="submit" style="background:#1a6feb;color:#fff;border:0;border-radius:8px;padding:9px 16px;font-weight:600;cursor:pointer">Submit application</button>` +
    `</div></div>`;
  root.dataset.actionId = req.actionId;
  doc.documentElement.appendChild(root);
  return root;
}

/**
 * Build a Confirmer backed by the review panel. The returned function is what
 * you hand to ConfirmGate. It resolves approved only on a trusted click.
 */
export function createReviewConfirmer(
  doc: Document,
  entries: readonly ReviewEntry[] | (() => readonly ReviewEntry[]),
  hooks: ReviewHooks = {},
): Confirmer {
  return (req: ConfirmRequest) =>
    new Promise<ConfirmDecision>((resolve) => {
      const root = render(doc, req, typeof entries === "function" ? entries() : entries);
      const finish = (approved: boolean): void => {
        root.remove();
        resolve({ approved, actionId: req.actionId });
      };
      root.addEventListener("click", (ev) => {
        const btn = (ev.target as Element | null)?.closest<HTMLElement>("button[data-act]");
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === "submit") {
          // Only a real human gesture may approve. A synthetic click is a denial.
          if (!ev.isTrusted) {
            finish(false);
            return;
          }
          finish(true);
        } else if (act === "undo") {
          hooks.onUndoAll?.();
          finish(false);
        } else {
          hooks.onClose?.();
          finish(false);
        }
      });
      doc.addEventListener(
        "keydown",
        (ev) => {
          if (ev.key === "Escape" && doc.getElementById(REVIEW_ID) === root) finish(false);
        },
        { once: true },
      );
    });
}
