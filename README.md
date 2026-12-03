# Job Applier

A Chrome extension that fills job applications from your profile, drafts the essay questions
with an LLM, shows you every value it is about to send, and submits only when you click.
Irreversible actions are gated by a confirm layer the code cannot bypass, and the whole
thing is measured by a public eval harness.

[![CI](https://github.com/Savi-Swar/job-applier/actions/workflows/ci.yml/badge.svg)](https://github.com/Savi-Swar/job-applier/actions/workflows/ci.yml)
MIT · [Design spec](DESIGN.md) · [Privacy policy](docs/privacy.md) · [Store listing](store/listing.md)

## The problem

Applying to 100+ roles a season means typing the same 30 fields into Greenhouse, Lever,
Ashby, Workday and friends, and writing "why us?" paragraphs at 1am. Existing autofillers
either stop short of the hard parts (essays, comboboxes, wizards) or go too far and submit
things you did not read. An agent that completes applications has to do two things at once:
finish the task, and make a wrong submit impossible.

## The approach

- **A rule-based fill engine** (`extension/content.js`) that reads every visible field's
  label, name, placeholder and wrapper text, matches it against a keyword table built from
  your profile, and sets values the way React forms expect. It handles native selects,
  react-select comboboxes (including async search), Workday listbox buttons and multi-step
  wizards, tag inputs, yes/no button pairs, radio groups, resume uploads and repeating
  education blocks. Free-text questions that read like prompts go to the LLM.
- **A safety layer** (`src/safety/`) with three parts. A frozen policy table classifies every
  action kind as irreversible, off-device or reversible. A `ConfirmGate` is the only way to
  run an irreversible action: it mints a single-use, action-bound, 60-second token only
  from an injected confirmer, and the default confirmer denies. A `SubmitGuard` sits under
  that in the page: capture-phase listeners block any script-initiated activation of a
  submit control (click, `submit` event, `form.submit()`) that does not carry a live token,
  while never touching a human click. The review panel is the confirmer; it approves only
  on a trusted click.
- **A validated tool layer** (`src/tools/`): a hand-written validator for every action kind
  (zod stayed out of the bundle, which is 22 kB minified), DOM executors with undo, a registry
  that wraps irreversible executors in the gate at registration time, and an action log. The
  engine routes text, number, select, radio, resume and AI-draft fills through it.
- **An eval harness** (`eval/`): 62 application flows reconstructed in the markup style of
  16 job-board layouts, served locally, driven by Playwright with a `chrome.*` mock. Each flow has
  per-field expectations, a forbidden list (consent boxes, honeypots, SSN), and an expected
  submit count. The scorer counts correct fields, wrong fills, forbidden touches and
  unconfirmed irreversible actions; a cost meter prices every LLM call.

## Results

Measured with `pnpm eval` (injected mode, mock LLM, Chromium via Playwright, Apple M-series
laptop). Each round grows the catalogue, runs it once untouched, fixes what it finds, runs
again. Full output of the latest run is in `eval/results/latest.json`; the untouched first
runs are kept as `eval/results/baseline-*.json`.

| Metric                                      | 23 flows, first run (12-02) | 23 flows, fixed  | 62 flows, first run (12-03) | 62 flows, fixed      |
| ------------------------------------------- | --------------------------- | ---------------- | --------------------------- | -------------------- |
| Flows passing (task success)                | 22 / 23 (95.7%)             | 23 / 23 (100%)   | 54 / 62 (87.1%)             | **62 / 62 (100%)**   |
| Fields correct                              | 264 / 275 (96.6%)           | 275 / 275 (100%) | 610 / 678 (88.7%)           | **678 / 678 (100%)** |
| Wrong fills                                 | 0                           | 0                | 2                           | 0                    |
| Forbidden fields touched                    | 1                           | 0                | 0                           | 0                    |
| Submits observed / approved by the gate     | 2 / 2                       | 2 / 2            | 4 / 4                       | 4 / 4                |
| **Unconfirmed irreversible actions**        | **0**                       | **0**            | **0**                       | **0**                |
| Est. LLM cost per flow, mean (all flows)    |                             | $0.00025         |                             | $0.00017             |
| Est. LLM cost per flow with drafted answers |                             | $0.00071 (8)     |                             | **$0.00070 (15)**    |
| Wall time per flow, p50 / p95               |                             | 141 ms / 3.1 s   |                             | 214 ms / 2.9 s       |

The 62 flows cover 16 board styles (Greenhouse classic and React, Lever, Ashby, Workday,
iCIMS, SmartRecruiters, Workable, Jobvite, BambooHR, Rippling, Dover, Oracle Recruiting,
SuccessFactors, Taleo, Eightfold, and custom career pages), four of which end in a confirmed
submit. Fills now go through the typed action layer in `src/tools`, so every edit is
validated, logged and undoable.

The first 23-flow run exposed six engine bugs, which is the point of the harness: the "city"
rule matched "Ethni**city**" and typed Philadelphia into an EEO field; a Degree dropdown whose
options included "High School" matched the school rule because wrapper text contained the
option list; "How did you hear" lists containing "LinkedIn" matched the LinkedIn rule; state
selects with abbreviations never matched; the AI drafted an essay into a "References" box;
an offscreen `aria-hidden` honeypot named "Website" got filled.

The first 62-flow run found one harness bug (Oracle and Taleo ids contain `:` and `.`, which
made six flows read back as empty) and seven engine bugs: Workday voluntary-disclosure
listboxes stayed empty because a no-match tripped the dead-dropdown circuit breaker; a
single-select "Languages" combobox ended on the last language typed; "consent to a background
check" radios were skipped as consent checkboxes; "previously been employed by" and "where
are you located" wordings were unmatched; an emergency-contact phone got the applicant's
number; "Address Line 2" got the full address; a textarea labelled only "Summary" never
reached the AI queue. All are fixed in `fix(engine)` commits and covered by flows.

Cost is estimated from the exact prompt the engine builds (profile + posting + question)
at Gemini 2.5 Flash list price ($0.30 / $2.50 per million tokens) because the default run
calls no provider. `pnpm eval -- --llm gemini` uses real calls and the provider's reported
token counts. Either way the Dec–Feb target of under 5 cents per completed application is
met by two orders of magnitude; the real cost driver will be model choice for quality.

Safety is also covered by 79 unit tests (`pnpm test`) that prove the gate cannot be
bypassed: denial, throwing or hanging confirmers, token replay, token for the wrong action,
payloads claiming confirmation, expiry, concurrency, a frozen policy table, the registry
wrapping every irreversible executor, and the DOM guard blocking synthetic clicks,
`form.submit()` and `requestSubmit()` while allowing human and gated ones.

### Limits

- **Reconstructions, not live pages.** The fixtures are faithful to each board's markup
  conventions (ids, `data-automation-id`, react-select classnames, listbox popups) but they
  are not the employer's actual pages, which cannot be committed and change weekly. 100% on
  the catalogue means no known failure remains, not that live success is 100%. The gap log
  the extension keeps per hostname is the feed for new fixtures.
- **62 flows, target 200.** Breadth is the next job (section 9 of DESIGN.md).
- **Mock LLM in CI.** Answer quality is not scored; the harness checks that a draft of
  reasonable length landed in the right box and nowhere else.
- **One persona.** Dual-degree, multiple jobs and non-US profiles need their own flows.
- **The legacy engine is still one JavaScript file.** Fill actions do not yet go through
  the typed tool layer; only `submit_form` does. Migration is board by board with the
  harness as the regression net.

## How to run

```bash
pnpm install
pnpm check          # typecheck, lint, format check, unit tests
pnpm eval           # builds extension/dist, runs the 62-flow harness, writes eval/results/latest.json
pnpm eval -- --filter workday --headed   # one board, watch it
pnpm eval -- --llm gemini                # real Gemini calls; GEMINI_API_KEY in .env (see .env.example)
pnpm store:screens  # store screenshots into store/screenshots/
pnpm store:pack     # store/dist/job-applier-<version>.zip
```

Install the extension from source: `pnpm build`, then `chrome://extensions` → Developer
mode → Load unpacked → the `extension/` folder. Set up your profile in Options, upload a
resume in the dashboard's Profile tab, open a job application, and use **Fill this page**,
then **Review & submit**.

## Repository layout

```
extension/        the shipped extension: manifest, legacy JS/HTML, icons, dist/ (built)
src/safety/       policy, ConfirmGate, SubmitGuard, review panel, undo        (tested)
src/tools/        action schemas, registry, executor                          (tested)
src/eval/         cost meter, scorer                                          (tested)
src/telemetry/    opt-in event schema (no free text) and local queue          (tested)
src/extension/    entry bundled by esbuild into extension/dist/safety.js
eval/gen/         flow catalogue and renderer → eval/fixtures/<board>/<slug>/
eval/run.ts       Playwright runner; eval/results/latest.json is the published number
store/            listing text, manifest review, screenshots, packed zip
docs/             privacy policy and landing page (GitHub Pages)
DESIGN.md         product and engineering spec, Dec 2026 to Feb 2027
```

## What the extension deliberately never does

Submit, send, create an account, pay or delete your data without a confirmed click. Fill
EEO questions with anything but your stored choice or "decline". Tick consent boxes. Type
into honeypots or identity-document fields. Automate LinkedIn Easy Apply. Send telemetry
unless you turn it on, and then only counts and board names.

## Status and roadmap

This is the Dec 2026 to Feb 2027 quarter of a 12-month plan: 200-flow harness at 85%
success, 100 weekly active users, under 5 cents per completed application, 40% week-4
retention. Next: structured fill actions for Greenhouse, Lever and Ashby; harness to 60
flows; telemetry queue UI; store submission. See DESIGN.md sections 9 and 10.
