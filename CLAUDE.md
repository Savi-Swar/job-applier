# job-applier: project notes for Claude Code

Chrome extension (MV3) that fills job applications with an LLM agent behind a confirm gate,
plus a Playwright eval harness. Read DESIGN.md first; section 3 (safety) is non-negotiable.

## Commands

```bash
pnpm install
pnpm check                      # typecheck + lint + format:check + unit tests (CI job 1)
pnpm test                       # vitest, happy-dom; src/**/*.test.ts
pnpm build                      # esbuild src/extension/* -> extension/dist/
pnpm eval                       # build + run eval/run.ts (CI job 2), writes eval/results/latest.json
pnpm eval -- --filter lever --headed --llm mock|gemini --concurrency 4
pnpm eval:gen                   # regenerate eval/fixtures from eval/gen/flows.ts + eval/recorded/*.json (commit the output)
pnpm eval:matrix                # generate + run the 1,024-flow matrix (eval/fixtures-matrix, gitignored) -> eval/results/matrix-latest.json
pnpm eval:record -- <url> --board lever --slug acme   # record a page's STRUCTURE into eval/recorded/
pnpm eval:record -- --self-test # recorder must recover 95% of the curated fixtures' labels
pnpm store:screens / store:pack # store assets; store:pack:all adds the Firefox zip, store:lint:firefox runs addons-linter on it
pnpm bench:submit -- --agent <name> --by <login> --link <https://…>   # leaderboard entry -> eval/results/submissions/index.json
pnpm format                     # prettier (legacy extension/*.js|html are excluded on purpose)
```

## Architecture in one breath

`extension/content.js` (legacy engine, plain JS) scans fields → keyword rules from the saved
profile → sets values → collects `reviewEntries`. `extension/dist/safety.js` (bundled from
`src/`) loads first and exposes `window.__japSafety`: one `ConfirmGate` whose confirmer is
the review panel, one `SubmitGuard` on the document, and `actions` (the typed tool layer in
`src/tools`, through which every fill runs: DOM executors in `dom.ts`, react-select/listbox/tag
executors in `widgets.ts`). `extension/dist/telemetry.js` is loaded by
`background.js` with importScripts; the background is the only telemetry writer. `content.js` calls
`SAFETY.reviewAndSubmit(entries)`; that is the only way anything gets submitted.
`background.js` does LLM calls (Gemini key pool; optional local Claude bridge behind
`settings.claudeBridge`) and keeps a local cost ledger.

## Rules that keep the product safe

- Never add a code path that activates a submit control outside `ConfirmGate.perform`.
  The guard will block it anyway, and `pnpm eval` fails CI if a submit lands unapproved.
- `IRREVERSIBLE` in `src/safety/policy.ts` only grows; a new irreversible kind needs a test
  in `gate.test.ts`, a schema variant in `src/tools/schema.ts`, and a line in DESIGN.md 3.2.
- Telemetry events have no free-text fields. Add fields as enums or counts only. The
  harness validates every emitted event; `pnpm eval` fails on an invalid one.
- Matrix numbers (`eval/results/matrix-latest.json`) are reported next to curated numbers,
  never instead of them.
- Leaderboard entries (`eval/results/submissions/index.json`) are counts plus a login, a link
  and a commit; the validator rejects anything else. Re-run an outside agent before merging.
- `background.js` runs as a service worker in Chrome and as an event page in the Firefox
  build; anything it imports goes in the `importScripts(...)` call, which `scripts/pack.ts`
  reads to build the Firefox `background.scripts` list.
- Fixtures never contain real employer content. Expected values come from `eval/profile.ts`.
- Secrets: `.env` is gitignored; a Gemini key once lived in commit f30fd7c and must stay revoked.

## Conventions

TypeScript strict, ESLint strictTypeChecked, Prettier (110 cols), Vitest + happy-dom for
unit tests, Playwright for the harness, conventional commits, MIT. New code goes in `src/`;
touch `extension/*.js` only for minimal hooks into `dist/` or targeted engine fixes that a
flow in `eval/gen/flows.ts` covers.

## When the harness finds a bug

1. Add or adjust a flow in `eval/gen/flows.ts` that reproduces it, `pnpm eval:gen`.
2. Confirm it fails: `pnpm eval -- --filter <slug>`.
3. Fix the engine, re-run, commit fixture and fix separately (`feat(eval)` then `fix(engine)`).
4. Numbers in README "Results" come from `eval/results/latest.json`; update both together.
