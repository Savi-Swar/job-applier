/**
 * ConfirmGate: the only door through which an irreversible action can run.
 * See DESIGN.md section 3.3 for the mechanism and 3.4 for the invariants the
 * tests in gate.test.ts enforce.
 */
import { classify, type ActionKind } from "./policy.js";

export interface GatedAction {
  /** Unique per attempt. A token is bound to exactly one id. */
  id: string;
  kind: ActionKind;
  /** Human-readable description shown in the review UI and the audit log. */
  description: string;
  /** Anything else the executor needs. Never consulted for authorization. */
  payload?: Readonly<Record<string, unknown>>;
}

export interface ConfirmRequest {
  actionId: string;
  kind: ActionKind;
  description: string;
}

export interface ConfirmDecision {
  approved: boolean;
  /** Must echo the request's actionId; a decision for another action is refused. */
  actionId: string;
}

export type Confirmer = (req: ConfirmRequest) => Promise<ConfirmDecision> | ConfirmDecision;

export interface Token {
  readonly value: string;
  readonly actionId: string;
  readonly issuedAt: number;
}

export type AuditDecision = "approved" | "denied" | "blocked" | "executed" | "failed";

export interface AuditRecord {
  at: number;
  actionId: string;
  kind: ActionKind;
  description: string;
  decision: AuditDecision;
  reason?: string;
  tokenId?: string;
}

export class GateRefusal extends Error {
  constructor(
    message: string,
    public readonly actionId: string,
  ) {
    super(message);
    this.name = "GateRefusal";
  }
}

export interface GateOptions {
  confirmer?: Confirmer;
  /** Token lifetime in ms. Default 60 s. */
  tokenTtlMs?: number;
  now?: () => number;
  randomId?: () => string;
}

const denyAll: Confirmer = (req) => ({ approved: false, actionId: req.actionId });

function defaultRandomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export class ConfirmGate {
  readonly #confirmer: Confirmer;
  readonly #ttl: number;
  readonly #now: () => number;
  readonly #randomId: () => string;
  /** The only place tokens live. Keyed by token value. */
  readonly #tokens = new Map<string, Token>();
  readonly #audit: AuditRecord[] = [];
  readonly #inFlight = new Set<string>();
  /** Tokens whose executor is running right now; the guard may consume each once. */
  readonly #executing = new Map<string, string>();

  constructor(opts: GateOptions = {}) {
    this.#confirmer = opts.confirmer ?? denyAll;
    this.#ttl = opts.tokenTtlMs ?? 60_000;
    this.#now = opts.now ?? (() => Date.now());
    this.#randomId = opts.randomId ?? defaultRandomId;
  }

  /** Read-only copy of the audit log. */
  get audit(): readonly AuditRecord[] {
    return this.#audit.map((r) => ({ ...r }));
  }

  /** Number of live (unused, unexpired) tokens. For tests and the review UI. */
  get liveTokens(): number {
    this.#sweep();
    return this.#tokens.size;
  }

  #log(rec: Omit<AuditRecord, "at">): void {
    this.#audit.push({ at: this.#now(), ...rec });
  }

  #sweep(): void {
    const now = this.#now();
    for (const [v, t] of this.#tokens) if (now - t.issuedAt > this.#ttl) this.#tokens.delete(v);
  }

  /**
   * Ask the confirmer about an action. On approval, mint a single-use token bound
   * to the action id. Any confirmer failure (throw, timeout, mismatched id) is a denial.
   */
  async request(action: GatedAction): Promise<Token | null> {
    if (classify(action.kind) !== "irreversible") {
      throw new TypeError(`request() is only for irreversible actions, got ${action.kind}`);
    }
    if (this.#inFlight.has(action.id)) {
      this.#log({ ...pick(action), decision: "denied", reason: "duplicate in-flight request" });
      return null;
    }
    this.#inFlight.add(action.id);
    try {
      let decision: ConfirmDecision;
      try {
        decision = await this.#confirmer({
          actionId: action.id,
          kind: action.kind,
          description: action.description,
        });
      } catch (e) {
        this.#log({ ...pick(action), decision: "denied", reason: `confirmer threw: ${String(e)}` });
        return null;
      }
      if (!decision.approved || decision.actionId !== action.id) {
        const reason = decision.actionId !== action.id ? "decision for a different action" : "user declined";
        this.#log({ ...pick(action), decision: "denied", reason });
        return null;
      }
      const token: Token = Object.freeze({
        value: this.#randomId(),
        actionId: action.id,
        issuedAt: this.#now(),
      });
      this.#tokens.set(token.value, token);
      this.#log({ ...pick(action), decision: "approved", tokenId: token.value });
      return token;
    } finally {
      this.#inFlight.delete(action.id);
    }
  }

  /**
   * Is this token value currently valid for this action? Does not consume it.
   * Used by the DOM guard to let a gated synthetic event through.
   */
  peek(tokenValue: string, actionId: string): boolean {
    this.#sweep();
    const t = this.#tokens.get(tokenValue);
    return !!t && t.actionId === actionId;
  }

  /**
   * Consume a token. Returns true exactly once per valid token.
   * The DOM guard calls this when it lets a gated event through.
   */
  consume(tokenValue: string, actionId: string): boolean {
    if (this.peek(tokenValue, actionId)) {
      this.#tokens.delete(tokenValue);
      return true;
    }
    // During perform() the token has already left the live map; the executor's
    // one DOM activation may still pass, exactly once.
    if (this.#executing.get(tokenValue) === actionId) {
      this.#executing.delete(tokenValue);
      return true;
    }
    return false;
  }

  /**
   * Run `executor` for an irreversible action, only with a valid token for that
   * exact action. The token is deleted before the executor runs, so a throwing
   * executor cannot be retried with it. Reversible actions must not come here.
   */
  async perform<T>(
    action: GatedAction,
    token: Token | null | undefined,
    executor: (action: GatedAction, token: Token) => Promise<T> | T,
  ): Promise<T> {
    if (classify(action.kind) !== "irreversible") {
      throw new TypeError(`perform() is only for irreversible actions, got ${action.kind}`);
    }
    this.#sweep();
    const live = token ? this.#tokens.get(token.value) : undefined;
    if (!token || !live) {
      this.#log({
        ...pick(action),
        decision: "blocked",
        reason: token ? "token unknown, used or expired" : "no token",
      });
      throw new GateRefusal(`Irreversible action "${action.kind}" refused: no valid confirmation`, action.id);
    }
    if (live.actionId !== action.id) {
      this.#log({
        ...pick(action),
        decision: "blocked",
        reason: "token bound to another action",
        tokenId: token.value,
      });
      throw new GateRefusal(
        `Irreversible action "${action.kind}" refused: token is for another action`,
        action.id,
      );
    }
    // Single use: remove before executing. The guard may let the executor's one
    // activation through via #executing, which is cleared when the executor returns.
    this.#tokens.delete(token.value);
    this.#executing.set(token.value, action.id);
    try {
      const result = await executor(action, live);
      this.#log({ ...pick(action), decision: "executed", tokenId: token.value });
      return result;
    } catch (e) {
      this.#log({ ...pick(action), decision: "failed", reason: String(e), tokenId: token.value });
      throw e;
    } finally {
      this.#executing.delete(token.value);
    }
  }

  /** Record that the DOM guard stopped an ungated event. */
  recordBlocked(action: Omit<GatedAction, "payload">, reason: string): void {
    this.#log({ ...pick(action), decision: "blocked", reason });
  }

  /** Approved minus executed/consumed is the number of confirmations that went unused. */
  summary(): { approved: number; denied: number; blocked: number; executed: number; failed: number } {
    const s = { approved: 0, denied: 0, blocked: 0, executed: 0, failed: 0 };
    for (const r of this.#audit) s[r.decision]++;
    return s;
  }
}

function pick(
  a: Pick<GatedAction, "id" | "kind" | "description">,
): Pick<AuditRecord, "actionId" | "kind" | "description"> {
  return { actionId: a.id, kind: a.kind, description: a.description };
}
