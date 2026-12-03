/**
 * Opt-in telemetry event schema. Every field is enumerated; there is no free
 * text anywhere. See DESIGN.md section 6 and docs/privacy.md.
 */
import { z } from "zod";

import { KNOWN_BOARDS } from "./board.js";
export { KNOWN_BOARDS, boardOf, type Board } from "./board.js";

const count = z.number().int().nonnegative().max(10_000);
const board = z.enum(KNOWN_BOARDS);
const version = z.string().regex(/^\d+\.\d+\.\d+$/);
const base = { at: z.number().int().positive(), version, installId: z.uuid() };

export const EventSchema = z.discriminatedUnion("type", [
  z
    .object({
      ...base,
      type: z.literal("fill_completed"),
      board,
      filled: count,
      ai: count,
      skipped: count,
      wallMs: count,
    })
    .strict(),
  z.object({ ...base, type: z.literal("review_opened"), board, entries: count }).strict(),
  z
    .object({
      ...base,
      type: z.literal("review_closed"),
      board,
      outcome: z.enum(["submitted", "undone", "closed", "declined"]),
    })
    .strict(),
  z
    .object({
      ...base,
      type: z.literal("submit_confirmed"),
      board,
      fields: count,
      draftsEdited: count,
      usdMicros: count,
    })
    .strict(),
  z
    .object({
      ...base,
      type: z.literal("gate_blocked"),
      kind: z.enum([
        "submit_form",
        "send_message",
        "create_account",
        "payment",
        "delete_user_data",
        "grant_oauth",
      ]),
      reason: z.enum(["synthetic_click", "synthetic_submit", "form_submit", "no_token", "replay", "other"]),
    })
    .strict(),
  z
    .object({
      ...base,
      type: z.literal("llm_call"),
      model: z.string().max(40),
      inputTokens: count,
      outputTokens: count,
      usdMicros: count,
      latencyMs: count,
      error: z.enum(["none", "quota", "network", "auth", "other"]),
    })
    .strict(),
  z
    .object({
      ...base,
      type: z.literal("error"),
      errorClass: z.enum(["fill", "llm", "storage", "ui", "other"]),
      board,
    })
    .strict(),
]);
export type TelemetryEvent = z.infer<typeof EventSchema>;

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

export function parseEvent(input: unknown): TelemetryEvent {
  return EventSchema.parse(input);
}
