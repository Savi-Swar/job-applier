/**
 * ActionRegistry: kind → executor. Registering an executor for an irreversible
 * kind wraps it in the gate; there is no way to register an unwrapped one.
 */
import { ConfirmGate, type GatedAction, type Token } from "../safety/gate.js";
import { classify, type ActionKind } from "../safety/policy.js";
import type { Action, ActionOf } from "./schema.js";

export interface ExecContext {
  document: Document;
  /** Resolve the token for an irreversible action. Supplied by the review flow. */
  tokenFor?: (action: GatedAction) => Promise<Token | null>;
}

export interface ExecResult {
  ok: boolean;
  detail?: string;
  /** Inverse edit, if the action is reversible and changed something. */
  undo?: () => void;
}

export type Executor<K extends ActionKind> = (
  action: ActionOf<K>,
  ctx: ExecContext,
) => Promise<ExecResult> | ExecResult;

interface Entry {
  kind: ActionKind;
  wrapped: boolean;
  run: (action: Action, ctx: ExecContext) => Promise<ExecResult>;
}

export class ActionRegistry {
  readonly #entries = new Map<ActionKind, Entry>();
  readonly #gate: ConfirmGate;

  constructor(gate: ConfirmGate) {
    this.#gate = gate;
  }

  register<K extends ActionKind>(kind: K, executor: Executor<K>): void {
    if (this.#entries.has(kind)) throw new Error(`Executor for ${kind} already registered`);
    const irreversible = classify(kind) === "irreversible";
    const run = async (action: Action, ctx: ExecContext): Promise<ExecResult> => {
      const typed = action as ActionOf<K>;
      if (!irreversible) return executor(typed, ctx);
      const gated: GatedAction = { id: action.id, kind, description: describe(action) };
      const token = ctx.tokenFor ? await ctx.tokenFor(gated) : await this.#gate.request(gated);
      // perform() refuses without a valid token and audits the attempt.
      return this.#gate.perform(gated, token, () => executor(typed, ctx));
    };
    this.#entries.set(kind, { kind, wrapped: irreversible, run });
  }

  has(kind: ActionKind): boolean {
    return this.#entries.has(kind);
  }

  /** For the static invariant test: every irreversible kind registered is wrapped. */
  entries(): readonly { kind: ActionKind; wrapped: boolean }[] {
    return [...this.#entries.values()].map((e) => ({ kind: e.kind, wrapped: e.wrapped }));
  }

  async run(action: Action, ctx: ExecContext): Promise<ExecResult> {
    const e = this.#entries.get(action.kind);
    if (!e) return { ok: false, detail: `No executor for ${action.kind}` };
    return e.run(action, ctx);
  }
}

function describe(action: Action): string {
  const t = "target" in action ? action.target.label || action.target.selector : "";
  return `${action.kind}${t ? ` on "${t}"` : ""}`;
}
