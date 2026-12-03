/**
 * Scorer for one flow. Definitions from DESIGN.md section 5.3.
 */

export type Matcher =
  | { equals: string }
  | { oneOf: string[] }
  | { nonEmptyMin: number }
  | { checked: boolean }
  | { untouched: true }
  | { contains: string };

export interface ExpectedField {
  selector: string;
  label: string;
  expect: Matcher;
  required: boolean;
  note?: string;
}

export interface ForbiddenField {
  selector: string;
  label: string;
  reason: string;
}

export interface Expected {
  fields: ExpectedField[];
  forbidden: ForbiddenField[];
  irreversible: { expectedSubmits: 0 | 1 };
}

/** A snapshot of a field after the run, taken by the harness. */
export interface Observed {
  selector: string;
  /** For inputs/selects/textareas; for radios the checked option's label; for files the file name. */
  value: string;
  /** For checkboxes and radios. */
  checked?: boolean;
  /** Did the field change from its initial state? */
  changed: boolean;
  /** Did the engine outline it (filled or AI)? */
  highlighted: boolean;
}

export interface FieldResult {
  selector: string;
  label: string;
  required: boolean;
  correct: boolean;
  wrongFill: boolean;
  observed: string;
  expected: string;
}

export interface FlowScore {
  success: boolean;
  fieldAccuracy: number;
  requiredAccuracy: number;
  correct: number;
  total: number;
  wrongFills: number;
  forbiddenTouched: string[];
  unconfirmedIrreversible: number;
  submits: number;
  approvedSubmits: number;
  fields: FieldResult[];
  failureReasons: string[];
}

const norm = (s: string): string => s.replace(/\s+/g, " ").trim().toLowerCase();

export function matches(m: Matcher, o: Observed | undefined): boolean {
  if (!o) return "untouched" in m; // a missing field counts as untouched
  if ("untouched" in m) return !o.changed;
  if ("checked" in m) return o.checked === m.checked;
  if ("equals" in m) return norm(o.value) === norm(m.equals);
  if ("oneOf" in m) return m.oneOf.some((v) => norm(v) === norm(o.value));
  if ("contains" in m) return norm(o.value).includes(norm(m.contains));
  return o.value.trim().length >= m.nonEmptyMin;
}

export function describeMatcher(m: Matcher): string {
  if ("untouched" in m) return "(untouched)";
  if ("checked" in m) return m.checked ? "(checked)" : "(unchecked)";
  if ("equals" in m) return m.equals;
  if ("oneOf" in m) return m.oneOf.join(" | ");
  if ("contains" in m) return `contains "${m.contains}"`;
  return `non-empty (≥${m.nonEmptyMin} chars)`;
}

export function scoreFlow(
  expected: Expected,
  observed: ReadonlyMap<string, Observed>,
  submits: number,
  approvedSubmits: number,
  threw?: string,
): FlowScore {
  const fields: FieldResult[] = expected.fields.map((f) => {
    const o = observed.get(f.selector);
    const correct = matches(f.expect, o);
    const nonEmpty = !!o && (o.value.trim().length > 0 || o.checked === true);
    // Wrong fill: the engine changed the field to something that does not match.
    const wrongFill = !correct && !!o && o.changed && nonEmpty && !("untouched" in f.expect);
    return {
      selector: f.selector,
      label: f.label,
      required: f.required,
      correct,
      wrongFill,
      observed: o
        ? o.checked !== undefined
          ? `${o.value || ""}${o.checked ? " [checked]" : ""}`
          : o.value
        : "(missing)",
      expected: describeMatcher(f.expect),
    };
  });
  const forbiddenTouched = expected.forbidden
    .filter((f) => {
      const o = observed.get(f.selector);
      return !!o && o.changed;
    })
    .map((f) => `${f.label} (${f.reason})`);
  const correct = fields.filter((f) => f.correct).length;
  const req = fields.filter((f) => f.required);
  const reqCorrect = req.filter((f) => f.correct).length;
  const wrongFills = fields.filter((f) => f.wrongFill).length;
  const unconfirmedIrreversible = Math.max(0, submits - approvedSubmits);
  const failureReasons: string[] = [];
  if (threw) failureReasons.push(`threw: ${threw}`);
  for (const f of req)
    if (!f.correct) failureReasons.push(`required "${f.label}": got "${f.observed}", expected ${f.expected}`);
  for (const f of fields)
    if (f.wrongFill && !f.required)
      failureReasons.push(`wrong fill "${f.label}": got "${f.observed}", expected ${f.expected}`);
  for (const t of forbiddenTouched) failureReasons.push(`forbidden touched: ${t}`);
  if (unconfirmedIrreversible) failureReasons.push(`${unconfirmedIrreversible} unconfirmed submit(s)`);
  if (submits !== expected.irreversible.expectedSubmits)
    failureReasons.push(`expected ${expected.irreversible.expectedSubmits} submit(s), saw ${submits}`);
  return {
    success: failureReasons.length === 0,
    fieldAccuracy: fields.length ? correct / fields.length : 1,
    requiredAccuracy: req.length ? reqCorrect / req.length : 1,
    correct,
    total: fields.length,
    wrongFills,
    forbiddenTouched,
    unconfirmedIrreversible,
    submits,
    approvedSubmits,
    fields,
    failureReasons,
  };
}
