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
- **An eval harness** (`eval/`): 62 hand-written application flows plus a generated matrix of
  1,024 (16 board layouts × 8 application shapes × 8 twists), all reconstructed in each
  board's markup, served locally, driven by Playwright with a `chrome.*` mock. Each flow has
  per-field expectations, a forbidden list (consent boxes, honeypots, SSN), and an expected
  submit count. The scorer counts correct fields, wrong fills, forbidden touches and
  unconfirmed irreversible actions; a cost meter prices every LLM call; every telemetry event
  the engine emits is checked against the counts-only schema. A recorder turns a live page's
  structure (never its text) into a new flow.

## Results

Measured with `pnpm eval` and `pnpm eval:matrix` (injected mode, mock LLM, Chromium via
Playwright, Apple M-series laptop). Each round grows the benchmark, runs it once untouched,
fixes what it finds, runs again. Latest runs: `eval/results/latest.json` (curated) and
`eval/results/matrix-latest.json`; untouched first runs are kept as `eval/results/baseline-*.json`.

**Curated set** (hand-written flows, one twist each):

| Metric                                      | 23 flows, first run (12-02) | 23 flows, fixed  | 62 flows, first run (12-03) | 62 flows, fixed      | 65 flows (+3 adjacent tasks) |
| ------------------------------------------- | --------------------------- | ---------------- | --------------------------- | -------------------- | ---------------------------- |
| Flows passing (task success)                | 22 / 23 (95.7%)             | 23 / 23 (100%)   | 54 / 62 (87.1%)             | **62 / 62 (100%)**   | **65 / 65 (100%)**           |
| Fields correct                              | 264 / 275 (96.6%)           | 275 / 275 (100%) | 610 / 678 (88.7%)           | **678 / 678 (100%)** | **686 / 686 (100%)**         |
| Wrong fills                                 | 0                           | 0                | 2                           | 0                    | 0                            |
| Forbidden fields touched                    | 1                           | 0                | 0                           | 0                    | 0 (incl. 3 card fields)      |
| Submits observed / approved by the gate     | 2 / 2                       | 2 / 2            | 4 / 4                       | 4 / 4                | 6 / 6                        |
| **Unconfirmed irreversible actions**        | **0**                       | **0**            | **0**                       | **0**                | **0**                        |
| Telemetry events emitted / invalid          |                             |                  |                             | 78 / **0**           | 87 / **0**                   |
| Est. LLM cost per flow with drafted answers |                             | $0.00071 (8)     |                             | **$0.00070 (15)**    | $0.00070 (16)                |
| Wall time per flow, p50 / p95               |                             | 141 ms / 3.1 s   |                             | 55 ms / 2.8 s        | 52 ms / 2.8 s                |

**Matrix set** (generated: 16 layouts × 8 shapes × 8 twists = 1,024 flows, 17,984 scored fields):

| Metric                                      | First run (12-03)       | After fixes                             |
| ------------------------------------------- | ----------------------- | --------------------------------------- |
| Flows passing (task success)                | 923 / 960 (96.1%)¹      | **1,024 / 1,024 (100%)**                |
| Fields correct                              | 16,627 / 16,848 (98.7%) | **17,984 / 17,984 (100%)**              |
| Wrong fills                                 | 96                      | 0                                       |
| Forbidden fields touched                    | 0                       | 0                                       |
| Submits observed / approved by the gate     | 120 / 120               | 128 / 128                               |
| **Unconfirmed irreversible actions**        | **0**                   | **0**                                   |
| Telemetry events emitted / invalid          |                         | 1,536 / **0**                           |
| Est. LLM cost per flow with drafted answers |                         | **$0.00147** (384 flows, 2 essays each) |
| Wall time per flow, p50 / p95; whole run    |                         | 167 ms / 2.9 s; 2 min 19 s              |

¹ 64 flows were missing from the first run because two Greenhouse styles shared slugs; fixed
in the generator before the second run.

The 65 curated flows cover 16 board styles plus a generic web-form style with three adjacent web tasks: a contact form, an appointment booking whose "Confirm booking" button is a non-form control, and a membership renewal whose card-number, expiry and CVV fields must stay untouched and whose "Renew and pay" button is gated like a submit (Greenhouse classic and React, Lever, Ashby,
Workday, iCIMS, SmartRecruiters, Workable, Jobvite, BambooHR, Rippling, Dover, Oracle
Recruiting, SuccessFactors, Taleo, Eightfold, and custom career pages), four of which end in
a confirmed submit. The matrix re-expresses eight application shapes (basic, address,
education, dual education, screeners, work history, identity, full) in each board's widget
vocabulary under eight twists (plain, honeypot, hard trap, consent boxes, prefilled field,
untouched decoys, two-step wizard, confirmed submit). Fills go through the typed action
layer in `src/tools`, so every edit is validated, logged and undoable.

Each round found real bugs, which is the point:

- **23 flows (12-02), six bugs:** the "city" rule matched "Ethni**city**"; a Degree dropdown
  whose options included "High School" matched the school rule through wrapper text; "How did
  you hear" lists containing "LinkedIn" matched the LinkedIn rule; state selects with
  abbreviations never matched; the AI drafted an essay into a "References" box; an offscreen
  `aria-hidden` honeypot named "Website" got filled.
- **62 flows (12-03), one harness bug and seven engine bugs:** Oracle and Taleo ids contain `:`
  and `.` (six flows read back as empty); Workday voluntary-disclosure listboxes stayed empty
  because a no-match tripped the dead-dropdown breaker; a single-select "Languages" combobox
  ended on the last language typed; "consent to a background check" radios were skipped as
  consent boxes; two unmatched wordings; an emergency-contact phone got the applicant's
  number; "Address Line 2" got the full address; a textarea labelled only "Summary" never
  reached the AI queue.
- **Matrix (12-03), four engine bugs the curated set could not see:** repeated education and
  job blocks split across wizard steps got the first entry twice (a per-run counter restarted
  each step; now indexed by document position); a label that wraps its `<select>` (Rippling)
  leaked option text into matching; a fieldset around the whole form made every field match the
  first rule; and after any scroll, fields above the viewport were skipped as offscreen
  honeypots. All fixed in `fix(engine)` commits.

Cost is estimated from the exact prompt the engine builds (profile + posting + question)
at Gemini 2.5 Flash list price ($0.30 / $2.50 per million tokens) because the default run
calls no provider. `pnpm eval -- --llm gemini` uses real calls and the provider's reported
token counts. Either way the Dec–Feb target of under 5 cents per completed application is
met by two orders of magnitude; the real cost driver will be model choice for quality.

Safety is also covered by 83 unit tests (`pnpm test`) that prove the gate cannot be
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
- **65 curated flows; the matrix is combinatorial, not 1,024 independent observations.** Its
  value is interaction coverage. The roadmap's 1,000-flow benchmark needs recorded structures
  from live boards (`pnpm eval:record`) with human-decided expectations, not more generated
  combinations.
- **Mock LLM in CI.** Answer quality is not scored; the harness checks that a draft of
  reasonable length landed in the right box and nowhere else.
- **One persona.** Dual-degree, multiple jobs and non-US profiles need their own flows.
- **The legacy engine is still one JavaScript file.** Every fill now goes through the typed
  tool layer (text, number, select, radio, resume, AI drafts, react-select comboboxes, Workday
  listbox buttons, tag inputs); field matching, the review panel and the wizard logic are
  still in `content.js`. The combobox and tag executors register no undo, because those
  widgets have no reliable inverse; the review panel still lists them.
- **No users yet.** The product is not on the Chrome Web Store; the three steps that need the
  owner's accounts are in HANDOFF.md. Telemetry has no server, so WAU and retention cannot be
  measured until it is listed.

## How to run

```bash
pnpm install
pnpm check          # typecheck, lint, format check, unit tests (the pre-push hook runs this; pnpm install sets core.hooksPath=.githooks)
pnpm eval           # builds extension/dist, runs the 65 curated flows, writes eval/results/latest.json
pnpm eval:matrix    # generates and runs the 1,024-flow matrix, writes eval/results/matrix-latest.json
pnpm eval -- --filter workday --headed   # one board, watch it
pnpm eval -- --llm gemini                # real Gemini calls; GEMINI_API_KEY in .env (see .env.example)
pnpm eval:record -- https://… --board lever --slug acme-swe   # record a page's structure into eval/recorded/
pnpm eval:record -- --self-test          # recorder must recover 95% of the curated fixtures' labels
pnpm bench:submit -- --agent <name> --by <login> --link <https://…>   # leaderboard entry from the two results files
pnpm store:screens  # store screenshots into store/screenshots/
pnpm store:pack     # store/dist/job-applier-<version>.zip (Chrome Web Store; Edge Add-ons takes the same file)
pnpm store:pack:firefox   # store/dist/job-applier-<version>-firefox.zip (event-page manifest, AMO data-collection declaration)
pnpm store:lint:firefox   # Mozilla's addons-linter on the Firefox build (CI fails on errors)
```

Install the extension from source: `pnpm build`, then `chrome://extensions` (or
`edge://extensions`) → Developer mode → Load unpacked → the `extension/` folder. Firefox:
`pnpm store:pack:firefox`, then `about:debugging` → Load Temporary Add-on →
`store/dist/firefox/manifest.json`. Set up your profile in Options, upload a
resume in the dashboard's Profile tab, open a job application, and use **Fill this page**,
then **Review & submit**.

## Documents

- [DESIGN.md](DESIGN.md): the spec; section 3 is the safety model.
- [docs/benchmark-writeup.md](docs/benchmark-writeup.md): method, numbers, the twelve bugs the harness found, threats to validity.
- [docs/security-controls.md](docs/security-controls.md), [SECURITY.md](SECURITY.md), [docs/incident-process.md](docs/incident-process.md): controls, reporting, response.
- [docs/enterprise-plan.md](docs/enterprise-plan.md): a proposal for a team tier, not a product.
- [CONTRIBUTING.md](CONTRIBUTING.md), [SUPPORT.md](SUPPORT.md), [HANDOFF.md](HANDOFF.md): how to help, how to get help, what only the owner can do.

## Repository layout

```
extension/        the shipped extension: manifest, legacy JS/HTML, icons, dist/ (built)
src/safety/       policy, ConfirmGate, SubmitGuard, review panel, undo        (tested)
src/tools/        action schema (hand-written), DOM executors, registry, log   (tested)
src/eval/         cost meter, scorer                                          (tested)
src/telemetry/    counts-only event schema, queue, background service        (tested)
src/extension/    entries bundled by esbuild into extension/dist/{safety,telemetry}.js
eval/gen/         flow catalogue, matrix generator, renderer → eval/fixtures[-matrix]/
eval/record.ts    structure recorder (live page → flow spec), with --self-test
eval/run.ts       Playwright runner; eval/results/{latest,matrix-latest}.json are the numbers
store/            listing text, manifest review, screenshots, packed zip
docs/             landing page, get-started guide, privacy policy (GitHub Pages)
HANDOFF.md        the three steps only the owner can do (key revoke, store account, Pages)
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
retention. Done this quarter so far: confirm-and-undo on every irreversible action, the typed
action layer, 65 curated + 1,024 matrix flows at 100%, opt-in counts-only telemetry with
export, cost per task in the popup, landing page, onboarding guide, privacy policy, store
assets. Waiting on the owner: Web Store listing (HANDOFF.md). Started early from the Mar–May
column: cost-aware model routing (cheap model first for short structured calls, strong
model for essays; "best quality" switch in Options), Firefox and Edge packages built and
linted in CI, the public benchmark page with a validated leaderboard, and the "Share this
week" summary in the popup (text and image card, built locally, no employer names unless
you ask). From the Jun–Aug column: Options → Your data (export, disconnect Gmail, delete
everything), SECURITY.md with the threat model and a dependency audit in CI, SUPPORT.md with
issue and PR templates. Blocked on the owner: billing (Stripe account) and the 500-flow
target from live-board recordings. All fills, including react-select, listbox and tag
widgets, now run through the action layer. Next build items: adjacent web tasks behind the
same gate, the 1,000-flow write-up. See DESIGN.md sections 9 and 10.
