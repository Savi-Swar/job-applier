/**
 * Opt-in telemetry event schema. Every field is enumerated; there is no free
 * text anywhere. See DESIGN.md section 6 and docs/privacy.md.
 *
 * Hand-written validator (no zod) so the bundle that ships in the extension
 * stays small. `EventSchema.options[i].shape` lists each variant's keys so the
 * privacy test can prove no variant carries a forbidden field.
 */
import { KNOWN_BOARDS, type Board } from "./board.js";
export { KNOWN_BOARDS, boardOf, type Board } from "./board.js";

type Check = (v: unknown) => boolean;

const count: Check = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10_000;
const positiveInt: Check = (v) => typeof v === "number" && Number.isInteger(v) && v > 0;
const version: Check = (v) => typeof v === "string" && /^\d+\.\d+\.\d+$/.test(v);
const uuid: Check = (v) =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const oneOf =
  (vals: readonly string[]): Check =>
  (v) =>
    typeof v === "string" && vals.includes(v);
const shortString: Check = (v) => typeof v === "string" && v.length <= 40;
const board = oneOf(KNOWN_BOARDS);

const base = { at: positiveInt, version, installId: uuid };

export const GATE_KINDS = [
  "submit_form",
  "send_message",
  "create_account",
  "payment",
  "delete_user_data",
  "grant_oauth",
] as const;
export const GATE_REASONS = [
  "synthetic_click",
  "synthetic_submit",
  "form_submit",
  "no_token",
  "replay",
  "other",
] as const;
export const REVIEW_OUTCOMES = ["submitted", "undone", "closed", "declined"] as const;
export const LLM_ERRORS = ["none", "quota", "network", "auth", "other"] as const;
export const ERROR_CLASSES = ["fill", "llm", "storage", "ui", "other"] as const;
export const SHARE_KINDS = ["text", "image"] as const;

interface Variant {
  type: string;
  shape: Record<string, Check>;
}

const variant = (type: string, shape: Record<string, Check>): Variant => ({
  type,
  shape: { ...base, type: oneOf([type]), ...shape },
});

export const EventSchema = {
  options: [
    variant("fill_completed", { board, filled: count, ai: count, skipped: count, wallMs: count }),
    variant("review_opened", { board, entries: count }),
    variant("review_closed", { board, outcome: oneOf(REVIEW_OUTCOMES) }),
    variant("submit_confirmed", { board, fields: count, draftsEdited: count, usdMicros: count }),
    variant("gate_blocked", { kind: oneOf(GATE_KINDS), reason: oneOf(GATE_REASONS) }),
    variant("llm_call", {
      model: shortString,
      inputTokens: count,
      outputTokens: count,
      usdMicros: count,
      latencyMs: count,
      error: oneOf(LLM_ERRORS),
    }),
    variant("error", { errorClass: oneOf(ERROR_CLASSES), board }),
    variant("share_created", { kind: oneOf(SHARE_KINDS), applied: count }),
  ] as readonly Variant[],
};

interface EventBase {
  at: number;
  version: string;
  installId: string;
}
export type TelemetryEvent = EventBase &
  (
    | { type: "fill_completed"; board: Board; filled: number; ai: number; skipped: number; wallMs: number }
    | { type: "review_opened"; board: Board; entries: number }
    | { type: "review_closed"; board: Board; outcome: (typeof REVIEW_OUTCOMES)[number] }
    | { type: "submit_confirmed"; board: Board; fields: number; draftsEdited: number; usdMicros: number }
    | { type: "gate_blocked"; kind: (typeof GATE_KINDS)[number]; reason: (typeof GATE_REASONS)[number] }
    | {
        type: "llm_call";
        model: string;
        inputTokens: number;
        outputTokens: number;
        usdMicros: number;
        latencyMs: number;
        error: (typeof LLM_ERRORS)[number];
      }
    | { type: "error"; errorClass: (typeof ERROR_CLASSES)[number]; board: Board }
    | { type: "share_created"; kind: (typeof SHARE_KINDS)[number]; applied: number }
  );

/** Keys that must never appear in any event, checked by tests against the schema shapes. */
export const FORBIDDEN_KEYS = [
  "name",
  "email",
  "phone",
  "address",
  "url",
  "href",
  "title",
  "company",
  "answer",
  "text",
  "resume",
  "hostname",
] as const;

export class EventValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventValidationError";
  }
}

/** Strict parse: unknown type, missing key, wrong value or extra key all throw. */
export function parseEvent(input: unknown): TelemetryEvent {
  if (typeof input !== "object" || input === null || Array.isArray(input))
    throw new EventValidationError("event must be an object");
  const obj = input as Record<string, unknown>;
  const v = EventSchema.options.find((o) => o.type === obj.type);
  if (!v) throw new EventValidationError(`unknown event type ${JSON.stringify(obj.type)}`);
  for (const key of Object.keys(obj))
    if (!(key in v.shape)) throw new EventValidationError(`unrecognized key "${key}"`);
  for (const [key, check] of Object.entries(v.shape))
    if (!check(obj[key])) throw new EventValidationError(`invalid value for "${key}"`);
  return obj as unknown as TelemetryEvent;
}
