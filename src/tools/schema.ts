/**
 * Structured actions the agent can take, validated before anything runs.
 * Unknown kinds, extra keys and oversized strings are rejected.
 * Hand-written validator (no zod) so the content-script bundle stays small.
 * See DESIGN.md section 4.
 */
import { ACTION_KINDS, type ActionKind } from "../safety/policy.js";

export interface Target {
  selector: string;
  label: string;
  fieldText?: string;
}

export const SOURCES = ["profile", "rule", "answer", "ai", "file", "user"] as const;
export type Source = (typeof SOURCES)[number];

interface Base {
  id: string;
}
interface Targeted extends Base {
  target: Target;
}

export type Action =
  // Class A
  | (Targeted & { kind: "submit_form" })
  | (Targeted & { kind: "send_message"; body: string })
  | (Targeted & { kind: "create_account"; email: string })
  | (Targeted & { kind: "payment"; amountCents: number })
  | (Base & { kind: "delete_user_data"; what: string; count: number })
  | (Base & { kind: "grant_oauth"; provider: "google" })
  // Class B
  | (Targeted & { kind: "attach_file"; fileId: string })
  | (Targeted & { kind: "persist_step" })
  | (Base & { kind: "llm_call"; purpose: "draft" | "analyze" | "task"; promptChars: number })
  // Class C
  | (Targeted & { kind: "fill_text"; value: string; source: Source })
  | (Targeted & { kind: "fill_number"; value: number; source: Source })
  | (Targeted & { kind: "select_option"; option: string; source: Source })
  | (Targeted & { kind: "choose_radio"; optionLabel: string; source: Source })
  | (Targeted & { kind: "set_checkbox"; checked: boolean; source: Source })
  | (Targeted & { kind: "open_dropdown" })
  | (Targeted & { kind: "pick_option"; option: string; alternatives?: string[] })
  | (Targeted & { kind: "add_tag"; values: string[] })
  | (Targeted & { kind: "expand_section" })
  | (Targeted & { kind: "draft_answer"; question: string })
  | (Targeted & { kind: "highlight"; color: string })
  | (Targeted & { kind: "scroll_to" })
  | (Base & { kind: "read_page" });

export type ActionOf<K extends ActionKind> = Extract<Action, { kind: K }>;

// Compile-time check: every policy kind has exactly one variant.
type AssertNever<T extends never> = T;
export type MissingKinds = AssertNever<Exclude<ActionKind, Action["kind"]>>;
export type ExtraKinds = AssertNever<Exclude<Action["kind"], ActionKind>>;

export class ActionValidationError extends Error {
  constructor(
    message: string,
    public readonly issues: readonly string[],
  ) {
    super(message);
    this.name = "ActionValidationError";
  }
}

// ---- tiny validator -------------------------------------------------------

type Check = (v: unknown, path: string, issues: string[]) => void;

const str =
  (max: number, min = 0): Check =>
  (v, p, issues) => {
    if (typeof v !== "string") issues.push(`${p}: expected string`);
    else if (v.length < min) issues.push(`${p}: too short`);
    else if (v.length > max) issues.push(`${p}: too long (max ${String(max)})`);
  };
const num =
  (opts: { int?: boolean; min?: number } = {}): Check =>
  (v, p, issues) => {
    if (typeof v !== "number" || !Number.isFinite(v)) issues.push(`${p}: expected number`);
    else if (opts.int && !Number.isInteger(v)) issues.push(`${p}: expected integer`);
    else if (opts.min !== undefined && v < opts.min) issues.push(`${p}: below ${String(opts.min)}`);
  };
const bool: Check = (v, p, issues) => {
  if (typeof v !== "boolean") issues.push(`${p}: expected boolean`);
};
const oneOf =
  (vals: readonly string[]): Check =>
  (v, p, issues) => {
    if (typeof v !== "string" || !vals.includes(v)) issues.push(`${p}: expected one of ${vals.join("|")}`);
  };
const email: Check = (v, p, issues) => {
  if (typeof v !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || v.length > 254)
    issues.push(`${p}: expected email`);
};
const strArray =
  (max: number, each: Check): Check =>
  (v, p, issues) => {
    if (!Array.isArray(v)) issues.push(`${p}: expected array`);
    else if (v.length > max) issues.push(`${p}: too many items`);
    else
      v.forEach((x, i) => {
        each(x, `${p}.${String(i)}`, issues);
      });
  };

const TARGET_SHAPE: Record<string, Check> = { selector: str(500, 1), label: str(300), fieldText: str(1000) };
const TARGET_OPTIONAL = new Set(["fieldText"]);
/** Keys a kind may omit. Everything else in SHAPES is required. */
const OPTIONAL: Partial<Record<ActionKind, ReadonlySet<string>>> = {
  pick_option: new Set(["alternatives"]),
};

function checkShape(
  v: unknown,
  p: string,
  shape: Record<string, Check>,
  optional: ReadonlySet<string>,
  issues: string[],
): void {
  if (typeof v !== "object" || v === null || Array.isArray(v)) {
    issues.push(`${p || "(root)"}: expected object`);
    return;
  }
  const obj = v as Record<string, unknown>;
  for (const key of Object.keys(obj))
    if (!(key in shape)) issues.push(`${p ? p + "." : ""}${key}: Unrecognized key`);
  for (const [key, check] of Object.entries(shape)) {
    const val = obj[key];
    if (val === undefined) {
      if (!optional.has(key)) issues.push(`${p ? p + "." : ""}${key}: required`);
      continue;
    }
    check(val, `${p ? p + "." : ""}${key}`, issues);
  }
}

const target: Check = (v, p, issues) => {
  checkShape(v, p, TARGET_SHAPE, TARGET_OPTIONAL, issues);
};

const id = str(80, 1);
const short = str(2_000);
const long = str(20_000);
const source = oneOf(SOURCES);
const kindCheck = oneOf(ACTION_KINDS);

/** Field checks per kind, beyond `id` and `kind`. */
const SHAPES: Record<ActionKind, Record<string, Check>> = {
  submit_form: { target },
  send_message: { target, body: long },
  create_account: { target, email },
  payment: { target, amountCents: num({ int: true, min: 0 }) },
  delete_user_data: { what: short, count: num({ int: true, min: 0 }) },
  grant_oauth: { provider: oneOf(["google"]) },
  attach_file: { target, fileId: id },
  persist_step: { target },
  llm_call: { purpose: oneOf(["draft", "analyze", "task"]), promptChars: num({ int: true, min: 0 }) },
  fill_text: { target, value: long, source },
  fill_number: { target, value: num(), source },
  select_option: { target, option: short, source },
  choose_radio: { target, optionLabel: short, source },
  set_checkbox: { target, checked: bool, source },
  open_dropdown: { target },
  pick_option: { target, option: short, alternatives: strArray(20, short) },
  add_tag: { target, values: strArray(20, short) },
  expand_section: { target },
  draft_answer: { target, question: short },
  highlight: { target, color: str(20) },
  scroll_to: { target },
  read_page: {},
};

/** Parse untrusted input into an Action or throw ActionValidationError. */
export function parseAction(input: unknown): Action {
  const issues: string[] = [];
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ActionValidationError("Invalid action: (root): expected object", ["(root): expected object"]);
  }
  const kind = (input as { kind?: unknown }).kind;
  kindCheck(kind, "kind", issues);
  if (issues.length) throw new ActionValidationError(`Invalid action: ${issues.join("; ")}`, issues);
  const shape = { id, kind: kindCheck, ...SHAPES[kind as ActionKind] };
  checkShape(input, "", shape, OPTIONAL[kind as ActionKind] ?? new Set(), issues);
  if (issues.length) throw new ActionValidationError(`Invalid action: ${issues.join("; ")}`, issues);
  // Validated: narrow by construction.
  return input as Action;
}

export function kindsCovered(): readonly ActionKind[] {
  return ACTION_KINDS;
}
