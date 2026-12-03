# Security policy

## Reporting a vulnerability

Open a private report at https://github.com/Savi-Swar/job-applier/security/advisories/new
(GitHub private vulnerability reporting). If that is unavailable, open an issue titled
"Security contact requested" with no details and the maintainer will reply with a channel.
Expect an acknowledgement within 72 hours and a fix or a written decision within 14 days for
anything that can submit, send, pay or delete without the user's click.

Please do not test against real employers' application forms. The eval harness
(`pnpm eval`) runs the full extension against local reconstructions; use it.

## What counts

In scope, in order of severity:

1. Any path that performs an irreversible action (submit, send, create account, payment,
   delete user data, grant OAuth) without a live token from `ConfirmGate` (DESIGN.md 3.2–3.3).
2. Data leaving the browser other than the four documented destinations (employer form on
   confirmed submit, the user's own configured LLM provider, public board APIs, Gmail
   read-only when connected): see `docs/privacy.md`.
3. Free text reaching the telemetry queue (schema in `src/telemetry/events.ts`).
4. Profile or resume content reachable by a page script (content scripts keep profile data
   in their isolated world; the review panel renders text, never HTML from the page).
5. Dependency vulnerabilities in anything that ships in `extension/dist` (CI runs
   `pnpm audit --prod --audit-level high`; the shipped bundles have no runtime dependencies).

Out of scope: the local Claude CLI bridge (developer-only, off by default, excluded from
store packages); LinkedIn or other login-gated boards (not automated by design); rate limits
of the user's own Gemini key.

## Threat model in one paragraph

The attacker is a web page the extension runs on. It can read and change its own DOM and
fire synthetic events, so the engine treats page content as data: labels are matched, never
executed; the submit guard distinguishes trusted clicks from synthetic ones and blocks
`form.submit()`/`requestSubmit()` without a token; irreversible actions need a single-use
token minted only by a real click on the extension's review panel. Secrets (API key, Gmail
tokens) live in `chrome.storage.local`, which pages cannot read. The service worker makes
network calls only to Google's Gemini and OAuth endpoints, the public board APIs listed in
`sources.js`, and the posting URL the user asked to analyze. DESIGN.md section 11 lists the
residual risks.

## Supported versions

The latest release on `master` and the version currently in the stores. Older versions get
no fixes.
