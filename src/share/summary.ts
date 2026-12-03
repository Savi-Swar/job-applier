/**
 * Shareable summary of a user's recent applications: the growth loop in the
 * roadmap's Mar–May column. Built entirely from local storage (tracker and the
 * cost ledger); nothing leaves the browser unless the user copies or saves it.
 *
 * Privacy default: the text and the card name counts and board families, never
 * employers, titles or URLs. `includeCompanies` adds employer names only when
 * the user ticks the box in the popup.
 */
import { boardOf, type Board } from "../telemetry/board.js";

export interface TrackerEntry {
  url?: string;
  company?: string;
  title?: string;
  status?: string;
  appliedAt?: number | null;
  addedAt?: number;
}

export interface LedgerEntry {
  at: number;
  usd?: number;
}

export interface Summary {
  /** Window in days the summary covers. */
  days: number;
  applied: number;
  saved: number;
  /** Distinct board families among applications, "other" counted once. */
  boards: Board[];
  /** Distinct calendar days with at least one application. */
  activeDays: number;
  aiUsd: number;
  aiCalls: number;
  /** Employer names of applications in the window, de-duplicated, in order. */
  companies: string[];
}

export interface SummaryOptions {
  now?: number;
  days?: number;
}

const DAY_MS = 86_400_000;

function hostOf(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

export function summarize(
  tracker: Readonly<Record<string, TrackerEntry>>,
  ledger: readonly LedgerEntry[],
  opts: SummaryOptions = {},
): Summary {
  const now = opts.now ?? Date.now();
  const days = opts.days ?? 7;
  const since = now - days * DAY_MS;
  const entries = Object.values(tracker);
  const applied = entries.filter(
    (e) =>
      e.status === "applied" && typeof e.appliedAt === "number" && e.appliedAt >= since && e.appliedAt <= now,
  );
  const saved = entries.filter(
    (e) => e.status !== "applied" && typeof e.addedAt === "number" && e.addedAt >= since && e.addedAt <= now,
  );
  const boards = [...new Set(applied.map((e) => boardOf(hostOf(e.url))))];
  const activeDays = new Set(applied.map((e) => new Date(e.appliedAt ?? 0).toDateString())).size;
  const calls = ledger.filter((c) => c.at >= since && c.at <= now);
  const aiUsd = calls.reduce((s, c) => s + (c.usd ?? 0), 0);
  const companies = [...new Set(applied.map((e) => (e.company ?? "").trim()).filter((c) => c.length > 0))];
  return {
    days,
    applied: applied.length,
    saved: saved.length,
    boards,
    activeDays,
    aiUsd,
    aiCalls: calls.length,
    companies,
  };
}

export const SITE = "savi-swar.github.io/job-applier";

export function money(usd: number): string {
  if (usd === 0) return "$0.00";
  if (usd < 0.01) return `${(usd * 100).toFixed(2)}¢`;
  return `$${usd.toFixed(2)}`;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${String(n)} ${n === 1 ? one : many}`;

export function summaryText(s: Summary, includeCompanies = false): string {
  const span = s.days === 7 ? "This week" : `In the last ${plural(s.days, "day")}`;
  if (s.applied === 0) {
    return `${span} I set up ${plural(s.saved, "application")} to work on with Job Applier. Every submit still needs my click. ${SITE}`;
  }
  const boardsBit = s.boards.length > 1 ? ` across ${plural(s.boards.length, "job-board system")}` : "";
  const daysBit = s.activeDays > 1 ? ` on ${plural(s.activeDays, "day")}` : "";
  const aiBit = s.aiCalls > 0 ? ` AI drafting cost ${money(s.aiUsd)} total.` : "";
  const who =
    includeCompanies && s.companies.length > 0
      ? ` (${s.companies.slice(0, 6).join(", ")}${s.companies.length > 6 ? ", …" : ""})`
      : "";
  return `${span} I applied to ${plural(s.applied, "role")}${boardsBit}${daysBit} with Job Applier${who}.${aiBit} It fills the form, I review every value, and nothing is submitted without my click. ${SITE}`;
}

const esc = (t: string): string =>
  t.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

/** 1200×630 social card as SVG. Counts only; no employer names ever on the image. */
export function summaryCardSvg(s: Summary): string {
  const stat = (x: number, label: string, value: string): string =>
    `<text x="${String(x)}" y="400" font-size="88" font-weight="700" fill="#ffffff">${esc(value)}</text>` +
    `<text x="${String(x)}" y="450" font-size="26" fill="#c7d2fe">${esc(label)}</text>`;
  const span = s.days === 7 ? "this week" : `last ${plural(s.days, "day")}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Job Applier weekly summary">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f172a"/><stop offset="1" stop-color="#1e3a8a"/></linearGradient></defs>` +
    `<rect width="1200" height="630" fill="url(#g)"/>` +
    `<text x="80" y="130" font-family="-apple-system, Segoe UI, Helvetica, Arial, sans-serif" font-size="40" font-weight="700" fill="#e2e8f0">Job Applier</text>` +
    `<text x="80" y="190" font-family="-apple-system, Segoe UI, Helvetica, Arial, sans-serif" font-size="30" fill="#c7d2fe">Applications ${esc(span)}</text>` +
    `<g font-family="-apple-system, Segoe UI, Helvetica, Arial, sans-serif">` +
    stat(80, "applications sent", String(s.applied)) +
    stat(420, "job-board systems", String(s.boards.length)) +
    stat(760, "AI drafting cost", s.aiCalls > 0 ? money(s.aiUsd) : "$0.00") +
    `</g>` +
    `<text x="80" y="540" font-family="-apple-system, Segoe UI, Helvetica, Arial, sans-serif" font-size="26" fill="#e2e8f0">Every value reviewed. Nothing submitted without a click.</text>` +
    `<text x="80" y="585" font-family="-apple-system, Segoe UI, Helvetica, Arial, sans-serif" font-size="24" fill="#93c5fd">${esc(SITE)}</text>` +
    `</svg>`
  );
}
