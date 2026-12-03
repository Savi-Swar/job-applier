/**
 * Structured actions the agent can take, validated with Zod before anything
 * runs. Unknown kinds, extra keys and oversized strings are rejected.
 * See DESIGN.md section 4.
 */
import { z } from "zod";
import { ACTION_KINDS, type ActionKind } from "../safety/policy.js";

const id = z.string().min(1).max(80);
const shortText = z.string().max(2_000);
const longText = z.string().max(20_000);

export const TargetSchema = z
  .object({
    selector: z.string().min(1).max(500),
    label: z.string().max(300),
    fieldText: z.string().max(1_000).optional(),
  })
  .strict();
export type Target = z.infer<typeof TargetSchema>;

export const SourceSchema = z.enum(["profile", "rule", "answer", "ai", "file", "user"]);
export type Source = z.infer<typeof SourceSchema>;

const base = { id, target: TargetSchema };

export const ActionSchema = z.discriminatedUnion("kind", [
  // Class A
  z.object({ ...base, kind: z.literal("submit_form") }).strict(),
  z.object({ ...base, kind: z.literal("send_message"), body: longText }).strict(),
  z.object({ ...base, kind: z.literal("create_account"), email: z.email() }).strict(),
  z.object({ ...base, kind: z.literal("payment"), amountCents: z.number().int().nonnegative() }).strict(),
  z
    .object({
      id,
      kind: z.literal("delete_user_data"),
      what: shortText,
      count: z.number().int().nonnegative(),
    })
    .strict(),
  z.object({ id, kind: z.literal("grant_oauth"), provider: z.enum(["google"]) }).strict(),
  // Class B
  z.object({ ...base, kind: z.literal("attach_file"), fileId: id }).strict(),
  z.object({ ...base, kind: z.literal("persist_step") }).strict(),
  z
    .object({
      id,
      kind: z.literal("llm_call"),
      purpose: z.enum(["draft", "analyze", "task"]),
      promptChars: z.number().int().nonnegative(),
    })
    .strict(),
  // Class C
  z.object({ ...base, kind: z.literal("fill_text"), value: longText, source: SourceSchema }).strict(),
  z.object({ ...base, kind: z.literal("fill_number"), value: z.number(), source: SourceSchema }).strict(),
  z.object({ ...base, kind: z.literal("select_option"), option: shortText, source: SourceSchema }).strict(),
  z
    .object({ ...base, kind: z.literal("choose_radio"), optionLabel: shortText, source: SourceSchema })
    .strict(),
  z.object({ ...base, kind: z.literal("set_checkbox"), checked: z.boolean(), source: SourceSchema }).strict(),
  z.object({ ...base, kind: z.literal("open_dropdown") }).strict(),
  z.object({ ...base, kind: z.literal("pick_option"), option: shortText }).strict(),
  z.object({ ...base, kind: z.literal("add_tag"), values: z.array(shortText).max(20) }).strict(),
  z.object({ ...base, kind: z.literal("expand_section") }).strict(),
  z.object({ ...base, kind: z.literal("draft_answer"), question: shortText }).strict(),
  z.object({ ...base, kind: z.literal("highlight"), color: z.string().max(20) }).strict(),
  z.object({ ...base, kind: z.literal("scroll_to") }).strict(),
  z.object({ id, kind: z.literal("read_page") }).strict(),
]);

export type Action = z.infer<typeof ActionSchema>;
export type ActionOf<K extends ActionKind> = Extract<Action, { kind: K }>;

// Compile-time check: every policy kind has exactly one schema variant.
type SchemaKinds = Action["kind"];
type AssertNever<T extends never> = T;
export type MissingKinds = AssertNever<Exclude<ActionKind, SchemaKinds>>;
export type ExtraKinds = AssertNever<Exclude<SchemaKinds, ActionKind>>;

export class ActionValidationError extends Error {
  constructor(
    message: string,
    public readonly issues: readonly string[],
  ) {
    super(message);
    this.name = "ActionValidationError";
  }
}

/** Parse untrusted input into an Action or throw ActionValidationError. */
export function parseAction(input: unknown): Action {
  const r = ActionSchema.safeParse(input);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
  throw new ActionValidationError(`Invalid action: ${issues.join("; ")}`, issues);
}

export function kindsCovered(): readonly ActionKind[] {
  return ACTION_KINDS;
}
