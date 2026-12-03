# Incident process

An incident is any of: a user reports an unconfirmed irreversible action; a wrong confirmed
submission caused by the extension (not by the user's profile data); data leaving the
browser to a destination not listed in the privacy policy; a leaked secret; a store listing
takedown. Ordinary bugs go through [SUPPORT.md](../SUPPORT.md).

## Severity

| Level | Definition                                                                                | First response | Fix or mitigation |
| ----- | ----------------------------------------------------------------------------------------- | -------------- | ----------------- |
| S1    | Unconfirmed submit, send, payment, account creation or deletion; data to an unlisted host | 24 h           | 72 h              |
| S2    | Wrong confirmed submission attributable to the engine; secret exposure; store takedown    | 72 h           | 14 d              |
| S3    | Privacy policy drift (feature shipped without the policy naming it); audit finding        | 7 d            | next release      |

## Steps

1. **Acknowledge** on the issue or advisory thread with the severity and a tracking id
   (`INC-YYYY-MM-DD-n`).
2. **Contain.** For S1: publish a store update that disables the affected path behind the
   existing gate (`IRREVERSIBLE` kinds cannot run without a token; if a bypass exists, remove
   the code path). For secret exposure: revoke first, rotate second, rewrite history last.
3. **Reproduce in the harness.** Add a flow under `eval/gen/flows.ts` that exhibits the
   failure; it becomes the regression test. Record the first failing run as
   `eval/results/baseline-<date>-<inc>.json`.
4. **Fix, verify, release.** `pnpm eval` and `pnpm eval:matrix` green, version bump, store
   upload (owner), note in the CHANGELOG section of the README.
5. **Write-up** in `docs/incidents/INC-….md`: timeline, root cause, what the gate did and did
   not catch, the invariant or test added. Link it from this page. Public by default; user
   data never appears in it.
6. **Tell affected users** through the extension's notification channel (a notice in the
   popup on next open) when their data or a submission was affected. Nothing is emailed; the
   extension has no addresses.

## Contacts and tooling

- Reports: GitHub private vulnerability reporting ([SECURITY.md](../SECURITY.md)) or issues.
- Audit trail: every irreversible attempt is in the gate's audit log (popup → audit); users
  can export it with their data (Options → Your data).
- Telemetry, when opted in, carries `gate_blocked` counts by kind and reason, which is how a
  systematic bypass attempt would show up without any page content.

## Incidents to date

None. The Gemini key committed in `f30fd7c` (2026-12-02) predates this process; it is tracked in
HANDOFF.md until the owner confirms revocation.
