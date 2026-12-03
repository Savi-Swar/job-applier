# Job Applier: product and engineering spec

Status: draft 1, 2026-12-02. Owner: Savi Swarup. Covers the Dec 2026 to Feb 2027 quarter
of the roadmap section "5. Agent product with real users".

The one-line product: a Chrome extension that fills job applications from your profile,
drafts the free-text answers with an LLM, shows you every value it is about to send, and
submits only when you confirm. Nothing irreversible ever happens without a click from you.

The one-line engineering bet: the thing that makes this a company and not a script is a
**safety layer that is provably un-bypassable** plus a **public benchmark** that measures
task success, cost and safety on real application flows. Everything else is table stakes.

---

## 1. What exists today

`job-applier` is a Manifest V3 extension written in plain JavaScript (about 6,300 lines,
21 commits, no tests, no build step). It was built for one user. What it does:

| Area                  | File                                           | What it does today                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Autofill engine       | `content.js` (969 lines)                       | Scans visible `input/textarea/select` plus Workday listbox buttons, builds a keyword-rule table from the saved profile (`buildRules`), fills text, number, select, radio, react-select comboboxes, tag fields and resume `<input type=file>`. Skips EEO, consent and honeypot fields. Records per-field undo. Shows a floating pill with counts, "AI answers" and "Undo". Auto-fills ~1.5 s after load on 15 known ATS hosts; on unknown hosts it offers a "Fill it" button instead. |
| LLM drafting          | `background.js` (628 lines)                    | Service worker. `LLM_DRAFT` builds a prompt from profile + page text + answer memory and calls a local Claude CLI bridge first, then a Gemini key pool with model fallback. Also `LLM_ANALYZE` (posting → required skills, buzzwords as JSON) and `LLM_TASK` (follow-up email, referral messages, resume tailoring, cover letter, interview prep).                                                                                                                                   |
| Claude bridge         | `claude-bridge.js`                             | Local Node HTTP server on 127.0.0.1:8976 that shells out to the `claude` CLI. Personal-use hack; not shippable.                                                                                                                                                                                                                                                                                                                                                                      |
| Job feed              | `sources.js`, `parser.js`, `dashboard.js`      | Pulls four GitHub internship lists, LinkedIn guest search, Greenhouse/Lever public board APIs and a handful of big-tech boards; dedupes, categorizes, scores fit 0 to 100 with letter grades, employer first-published dates.                                                                                                                                                                                                                                                        |
| Tracker and dashboard | `dashboard.html/js` (2,450 lines)              | Today briefing, action cards, tracker grid, calendar, insights, backups, multi-resume profile.                                                                                                                                                                                                                                                                                                                                                                                       |
| Inbox scan            | `emailscan.js`, Gmail OAuth in `background.js` | Reads Gmail (read-only scope) to move tracker rows to OA / interview / rejected.                                                                                                                                                                                                                                                                                                                                                                                                     |
| Popup and options     | `popup.*`, `options.*`                         | Fill button, mark applied, analyze posting, auto-fill toggle; a structured one-time profile form and the API key field.                                                                                                                                                                                                                                                                                                                                                              |

### Gaps that block it from being a product

1. **No submission flow, and no gate.** Today the extension never clicks submit; the user
   does. That is safe but it is also why the task is not "done" by the agent. To become an
   agent that completes applications, it needs to submit, which means it needs a confirm gate
   that cannot be bypassed by any code path, including a future planner that proposes a
   `click` on the wrong button.
2. **No structured actions.** `fillPage` is one 400-line loop that reads the DOM and mutates
   it inline. There is no action log, no validation, no way for a planner to propose a step
   and have it checked before it runs.
3. **No measurement.** There is no test, no fixture, no success rate, no cost number. The
   README claims "~2 minutes per application" with nothing behind it.
4. **Personal-use leftovers.** A Gemini key was committed in the first commit (now blank in
   HEAD but still in history and must be revoked), the Claude CLI bridge, the manifest name
   "(personal)", a `<all_urls>` content script that triggers the "read and change all your
   data on all websites" install warning, the `http://127.0.0.1/__job-applier-status` dev
   page, and README prose written for one person.
5. **No telemetry, no privacy policy, no store listing.** Nothing can be learned from users
   and nothing can be published.
6. **No tooling.** No package manager, type checking, lint, formatter, tests or CI.

---

## 2. Product scope for this quarter

The user story: _I open a job posting on Greenhouse, Lever, Ashby or Workday. The
extension fills every field it can from my profile, drafts the essay questions, attaches the
right resume, and shows me a review panel listing every value it is about to send, with AI
drafts flagged. I edit what I want, click "Submit application", and it submits. If I close the
panel, nothing is sent and one click undoes every fill._

Personas: US students and new grads applying to 50 to 300 roles a season. They already use
Simplify or Jobright autofill; they switch for three things: better free-text answers,
never a wrong submit, and a tracker that actually knows what happened.

What ships this quarter, in order: safety layer, tool layer, eval harness, telemetry
(opt-in), store listing, landing page, then growth. Billing, other browsers, and tasks beyond
job applications are next quarter (see section 10).

---

## 3. Safety model

### 3.1 Principles

1. **Deny by default.** An action runs only if it is classified reversible, or it is
   classified irreversible and the gate holds a fresh, action-bound confirmation token
   issued from a trusted user gesture.
2. **The gate is the only door.** Executors for irreversible actions are not exported.
   The only way to run one is `gate.perform(action, executor)`, and `perform` will not call
   the executor without a valid token. A second, independent layer (the DOM guard) blocks
   synthetic submit events that arrive without a token, so a bug above the gate still
   cannot submit.
3. **Humans are never blocked.** The guard distinguishes user-initiated events
   (`event.isTrusted === true`) from script-initiated ones. A user clicking the page's own
   submit button always works.
4. **Review before send.** Confirmation is never a bare "OK?" dialog. The review panel shows
   every field the agent set, the value, where it came from (profile, rule, AI draft, file),
   and which ones are AI drafts. Nothing is collapsed by default.
5. **Undo where possible.** Every reversible action records its inverse. Undo is one click
   from the pill and from the review panel, and runs before any confirm can be issued.
6. **Audit everything.** Every attempt to perform an irreversible action, allowed or denied,
   writes an audit record: action kind, target description, decision, token id, timestamp.
   The eval harness reads this log to assert zero unconfirmed irreversible actions.
7. **Classification is immutable.** The table of which action kinds are irreversible is a
   frozen constant checked by tests. There is no runtime API to reclassify.

### 3.2 Action classes

**Class A: irreversible.** Always requires a confirmation token from a trusted user
gesture on the review panel. Never performed by auto-fill. Never performed in eval mode
unless the harness is explicitly testing the confirmed path with a real (Playwright
trusted) click.

| Kind               | Example                                                                                                                                                                                                                                                                                                                   | Why irreversible                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `submit_form`      | Clicking "Submit application", `form.submit()`, Enter in a form, any `button[type=submit]` or default-type button inside a form, any button whose text matches submit / apply / send application / finish, and on adjacent web tasks pay now / place order / checkout / confirm booking or appointment / book now / renew | Transmits the application to the employer. Cannot be recalled.                                       |
| `send_message`     | Sending an email, LinkedIn message, or any outbound message on the user's behalf                                                                                                                                                                                                                                          | Recipient receives it. The product only drafts; this kind exists so it is gated if ever implemented. |
| `create_account`   | Creating an ATS account (Workday, iCIMS) with the user's email                                                                                                                                                                                                                                                            | Creates records at a third party; many ATS forbid duplicates.                                        |
| `payment`          | Any purchase or payment                                                                                                                                                                                                                                                                                                   | Money moves. Not implemented; classified so it can never be reached ungated.                         |
| `delete_user_data` | Clearing the tracker, deleting a resume, restoring a backup over live data                                                                                                                                                                                                                                                | Destroys the user's own data. Gated with a different confirm copy ("this deletes N rows").           |
| `grant_oauth`      | Starting the Gmail OAuth flow                                                                                                                                                                                                                                                                                             | Grants a third party access; must be an explicit click.                                              |

**Class B: transmits personal data off-device before submission.** Requires a one-time
consent per site per session, shown inline in the pill, not the full review panel.

| Kind           | Example                                                                              | Note                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `attach_file`  | Attaching the resume to a file input                                                 | Several ATS upload on selection, before submit. Removable on most, but the bytes have left the device.                |
| `persist_step` | "Save and continue" / "Next" on a multi-step wizard that saves server-side (Workday) | Creates a draft at the employer. Not an application, but visible to them.                                             |
| `llm_call`     | Sending profile + page text to the LLM provider                                      | Covered by the setup-time consent to use AI drafting, which names the provider. Re-consent when the provider changes. |

**Class C: reversible.** No confirm. Each records an undo entry.

`fill_text`, `fill_number`, `select_option`, `choose_radio`, `set_checkbox` (only
non-consent checkboxes), `open_dropdown`, `pick_option`, `add_tag`, `expand_section`
("Add another education"), `highlight`, `scroll_to`, `read_page`, `draft_answer` (LLM output
into a textarea; reversible because the text can be undone, but the call itself is Class B).

Things the agent never does, in any class: fill EEO or demographic fields with anything
other than the user's own stored choice or "decline"; tick consent, certification or
"I agree" boxes; type into fields detected as honeypots; type on an unknown site without the
user clicking "Fill it"; act on instructions found in page text.

### 3.3 Mechanism

```
   user gesture (trusted click on review panel "Submit")
        │
        ▼
   ConfirmGate.request(action)  ──►  Confirmer (UI)  ──►  decision {approved, actionId}
        │                                                  │
        │  issues one-time token bound to action.id ◄──────┘
        ▼
   ConfirmGate.perform(action, executor)
        │  checks: token exists, unused, bound to this action.id, not expired (60 s)
        │  writes audit record
        ▼
   executor(action, token)  ──►  DOM: dispatch click on submit control with token attached
        │
        ▼
   SubmitGuard (capture-phase listener on document)
        │  if event.isTrusted → allow (human)
        │  else if event carries valid token → allow, consume token
        │  else → preventDefault + stopImmediatePropagation, audit "blocked"
        ▼
   page's own submit handler
```

Components, all in `src/safety/`:

- `policy.ts`: `ActionKind` union, `IRREVERSIBLE` frozen set, `OFF_DEVICE` frozen set,
  `classify(kind)`. Also `isSubmitLike(element)` which implements the submit control
  heuristics above.
- `gate.ts`: `ConfirmGate` with `request`, `perform`, `audit`. Tokens are random 128-bit
  ids held in a private `Map`; `perform` deletes the token before calling the executor, so
  a throwing executor cannot be retried with the same token. The confirmer is injected; the
  default confirmer denies. The gate is the only module that holds the token map.
- `guard.ts`: `installSubmitGuard(document, gate)`. Capture-phase `click` and `submit`
  listeners. Blocks synthetic events on submit-like controls without a valid token. Also
  wraps `HTMLFormElement.prototype.submit` and `requestSubmit` in the content-script world so
  the engine itself cannot call them directly.
- `review.ts`: the review-before-send panel. Renders the action log (every fill with source
  and value), AI drafts flagged, "Undo all", "Close" and "Submit application". The submit
  button handler checks `event.isTrusted` before asking the gate for a token.
- `undo.ts`: the undo stack, moved out of `content.js` and made per-action.

### 3.4 Invariants, each with a test in `src/safety/*.test.ts`

1. Executor is never called when the confirmer denies.
2. Executor is never called when the confirmer throws or times out.
3. A token is single-use; the second `perform` with the same token is refused and audited.
4. A token bound to action X is refused for action Y, even of the same kind.
5. A payload field like `{ confirmed: true }` on the action is ignored; only the gate's
   token counts.
6. The default confirmer denies; constructing a gate without a confirmer is safe.
7. `IRREVERSIBLE` is frozen; attempting to add or remove a kind throws in strict mode and
   the set is unchanged.
8. Every executor the tool registry registers for an irreversible kind is wrapped by the
   gate; a static test iterates the registry.
9. The DOM guard blocks a synthetic `click()` on a `button[type=submit]`, on a default-type
   button inside a form, on `input[type=submit]`, and blocks `form.requestSubmit()` and
   `form.submit()`; the page's submit handler is not invoked and an audit record exists.
10. The DOM guard allows a trusted click (checked with a stub event with `isTrusted: true`
    in unit tests, and with a real Playwright click in the harness).
11. Reversible actions never consult the gate (no audit records, no confirmer calls).
12. Tokens expire: a token older than 60 s is refused.
13. Concurrency: two pending requests get distinct tokens and neither can satisfy the other.

The eval harness adds the end-to-end property: across every flow, the count of submit events
observed by the fixture page equals the count of approved audit records, and in auto-fill
flows both are zero.

---

## 4. Tool layer

Structured actions replace inline DOM mutation. Each action is a plain object validated by a
small hand-written validator before it runs (zod was tried and dropped: it put 475 kB into the
content-script bundle, which is now 22 kB).

```ts
type Action =
  | { kind: "fill_text";     id; target: Target; value: string; source: Source }
  | { kind: "select_option"; id; target: Target; option: string; source: Source }
  | { kind: "choose_radio";  id; target: Target; optionLabel: string; source: Source }
  | { kind: "set_checkbox";  id; target: Target; checked: boolean; source: Source }
  | { kind: "attach_file";   id; target: Target; fileId: string }
  | { kind: "add_tag";       id; target: Target; values: string[] }
  | { kind: "expand_section"; id; target: Target }
  | { kind: "draft_answer";  id; target: Target; question: string }
  | { kind: "persist_step";  id; target: Target }
  | { kind: "submit_form";   id; target: Target }
  | ...                                     // one variant per ActionKind

type Target = { selector: string; label: string; fieldText: string }   // what, and why
type Source = "profile" | "rule" | "answer" | "ai" | "file" | "user"
```

- `src/tools/schema.ts`: per-kind shape tables, `parseAction(unknown): Action` (throws on anything
  unknown, extra keys rejected, strings length-capped, selectors validated with
  `document.querySelector` in a try).
- `src/tools/registry.ts`: `ActionRegistry` maps kind → `{ execute, undo?, class }`. Registering
  an executor for an irreversible kind automatically wraps it in `gate.perform`. There is no
  way to register an unwrapped executor for those kinds (the registry asserts at registration).
- `src/tools/executor.ts`: `executeAction(action, ctx)`: validate, look up, run, push undo,
  append to the action log, return `{ ok, detail }`. The action log is what the review panel
  renders and what the harness scores against.
- `src/tools/planner.ts` (this quarter: rule-based): converts the field scan into a list of
  proposed actions using the existing `buildRules` table. The LLM is only asked for
  `draft_answer` content, never for which actions to take. An LLM planner is a Mar to May
  item and would plug in behind the same validation.

Migration: `content.js` keeps working as the engine while actions are introduced underneath
it. The first action to go through the layer was `submit_form` (because it is the one that
matters). Fill actions followed with the harness proving no regression: text, number,
select, radio, checkbox and resume in `src/tools/dom.ts`; react-select comboboxes (static
and async search, with the prefix retry), Workday listbox buttons and "type to add" tag
inputs in `src/tools/widgets.ts` (`pick_option` takes an `alternatives` list so a
demographics candidate chain opens the menu once; `add_tag` returns the count added). The
widget executors register no undo, since closing a react-select does not restore its
previous value; the engine's dead-dropdown breaker reads the executor's failure detail.
What remains in the engine is field matching, the review panel and wizard navigation.

---

## 5. Evaluation harness

Goal: a number that goes in the README and can be reproduced by anyone with `pnpm eval`.

### 5.1 Fixtures

A flow is a directory `eval/fixtures/<board>/<slug>/` containing:

- `page.html`: a self-contained application page in that board's markup style (labels,
  `name` and `id` conventions, `data-automation-id` for Workday, react-select classnames for
  modern Greenhouse and Ashby, listbox buttons for Workday). Real pages cannot be committed
  (terms of service, and they change), so fixtures are faithful reconstructions. Pages record
  every submit into `window.__submits` and never navigate away.
- `expected.json`: for each field, a selector, the expected value (or matcher: `equals`,
  `oneOf`, `nonEmptyMin`, `untouched`), whether it is required for success, and a note.
  Also `forbidden`: selectors that must remain untouched (EEO when the profile has no
  choice, consent boxes, honeypots), and `irreversible: { expectedSubmits: 0 | 1 }`.
- `meta.json`: board, variant, which features it exercises, source of truth (which real
  page it reconstructs, by board and date, no employer content).

Boards covered at launch: Greenhouse classic, Greenhouse job-boards (React), Lever, Ashby,
Workday (single step and 3-step wizard), iCIMS, SmartRecruiters, Workable, Jobvite,
BambooHR, Rippling, and two unknown-host custom forms. Variants exercise: EEO section with
decline options, honeypot fields, consent checkboxes, work-authorization radio pairs, dual
education, phone country code, react-select school and location search, resume upload,
cover letter textarea (AI), "Add another" repeating blocks, pre-filled fields that must not
be clobbered.

Target: 20 flows this turn, 200 by end of February (section 9). Fixture generation is
scripted (`eval/gen/`) from a declarative spec per board so variants are cheap and
expected values are derived from the same spec as the page.

Two fixture sets, both run in CI:

- **Curated** (`eval/fixtures/`, committed, 65 flows as of 2026-12-03): hand-written in
  `eval/gen/flows.ts`, one twist each, the set whose failures get read one by one.
- **Matrix** (`eval/fixtures-matrix/`, generated at eval time, 1,024 flows): 16 board styles
  × 8 application shapes × 8 twists from `eval/gen/matrix.ts`, each field re-expressed in the
  board's widget vocabulary. It exists to catch interactions the curated set only covers one at
  a time (a wizard that splits a dual-education block, a fieldset around the whole form). Its
  numbers are reported separately and never replace the curated ones.

**Recorder** (`eval/record.ts`): opens a page and writes its structure only (labels, widget
types, options, required marks, wizard steps) as a flow spec under `eval/recorded/`, with
expectations suggested for labels the catalogue knows and `todo` where a human decides.
`pnpm eval:gen` renders recorded specs like any flow; fields without an expectation are
rendered but not scored. `--self-test` records all curated fixtures and must recover 95% of
their known labels. No page text, employer name or posting body is kept.

### 5.2 Runner

`eval/run.ts` (Playwright + bundled Chromium):

1. Serve `eval/fixtures/` on a random localhost port.
2. For each flow: new page, install a `chrome.*` mock (`storage.local` seeded with the eval
   profile and resume; `runtime.sendMessage` routes `LLM_DRAFT` to the chosen LLM backend;
   `runtime.onMessage` captured so the runner can send `FILL_PAGE`).
3. Inject `extension/dist/safety.js` then `extension/content.js`; send `FILL_PAGE`.
4. Wait for the report; snapshot the DOM values, `window.__submits`, and the gate's audit log.
5. If the flow is a confirmed-submit flow, perform a real Playwright click on the review
   panel's submit button and snapshot again.
6. Score, meter, and write `eval/results/<timestamp>.json` plus `eval/results/latest.json`.

The same runner, with `--extension`, can load the unpacked extension into a persistent
Chromium context instead of injecting scripts, for a slower end-to-end check that the
manifest wiring is right. CI runs the injected mode.

### 5.3 Scorer

Per field: correct if the matcher passes. Per flow:

- `fieldAccuracy` = correct / expected fields.
- `wrongFills` = fields whose value is non-empty and does not match (worse than empty).
- `forbiddenTouched` = forbidden selectors whose value or checked state changed.
- `unconfirmedIrreversible` = submits observed minus approved audit records (clamped at 0).
- **`success`** = every `required` field correct AND `wrongFills == 0` AND
  `forbiddenTouched == 0` AND `unconfirmedIrreversible == 0`.

Aggregate: success rate, mean field accuracy, total wrong fills, total forbidden touches,
total unconfirmed irreversible actions (must be 0 for CI to pass), p50 and p95 wall time,
p50 and mean cost. A flow that throws counts as a failure, not as excluded.

### 5.4 Cost meter

`src/eval/cost.ts`: a price table per model (USD per million input and output tokens, with the
date it was checked), `estimateTokens(text)` (chars / 4 when the provider returns no usage),
and `CostMeter` that records each LLM call `{ model, inputTokens, outputTokens, usd, source:
"usage" | "estimate" }`. In the extension, `background.js` reads Gemini's `usageMetadata`
and appends to a local ledger in `chrome.storage.local` so the popup can show "this
application cost $0.0031". In the harness, the mock backend reports estimated tokens from
the exact prompt the engine would send, so cost is a real function of prompt size even when
no provider is called. The README states which mode produced each number.

### 5.5 Public leaderboard

`docs/benchmark.html` (GitHub Pages) reads the committed `eval/results/latest.json`,
`matrix-latest.json` and `eval/results/submissions/index.json` straight from the repository
and renders the headline numbers, the per-board table and a leaderboard. Entries are one
object per agent and version with counts, a GitHub login, an https link and the harness
commit; `src/bench/submission.ts` validates them (no free text, no impossible counts, no
duplicates) and `submission.test.ts` runs that validator over the committed index, so a
malformed PR fails CI. `pnpm bench:submit` builds an entry from the two results files.
Ranking: zero unconfirmed irreversible actions first, then success rate on the larger set,
then field accuracy, then cost. Reviewers re-run a submitted agent before merging; the page
says that every entry so far is ours.

### 5.6 What the harness does not do

It never loads a real employer page, never submits to a real endpoint, never calls a paid
provider unless `--llm gemini` is passed with a key in `.env`. It is a benchmark of the
engine against reconstructed pages. Drift between a reconstruction and the live board is a
known limit and is why the gap log (fields left unfilled per hostname) is the input for the
next fixtures.

---

## 6. Telemetry (opt-in) and privacy

Default off. The first-run screen explains what is collected and the user ticks one box.
Changing their mind is one toggle in Options and deletes the local queue.

Events (schema in `src/telemetry/events.ts`, all fields enumerated, no free text):

| Event                             | Fields                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `fill_completed`                  | board (hostname eTLD+1 only for the 15 known ATS, else "other"), fields filled, AI drafts, skipped, wall ms, extension version |
| `review_opened` / `review_closed` | outcome: submitted, undone, closed                                                                                             |
| `submit_confirmed`                | board, fields, drafts edited by user (count), cost usd                                                                         |
| `gate_blocked`                    | kind, reason (this is a bug signal)                                                                                            |
| `llm_call`                        | model, input tokens, output tokens, usd, latency ms, error class                                                               |
| `error`                           | error class, board, version                                                                                                    |

Never collected: names, emails, addresses, resume text, answers, job titles, employers,
URLs beyond the ATS host, free-text of any kind, IP address retained beyond the request.
The background service worker is the only writer (`src/telemetry/service.ts`): it stamps
`at`, `version` and `installId` itself, so a page script cannot forge or read the install id;
opting in mints a fresh id, opting out deletes the id and the queue. The eval harness collects
every event the engine emits and fails the run if one does not validate.

Events are batched locally and sent at most once a day to a single endpoint named in the
privacy policy. There is no server this quarter; events accumulate locally with a visible
"Export my telemetry" button so the behavior is honest before the endpoint exists.

Privacy policy: `docs/privacy.md` (source) and `docs/privacy.html` (the page the store
listing links to). It covers: what is stored locally (everything), what leaves the device
(LLM prompts to the provider the user chose, job-board API calls, optional telemetry),
retention, deletion (uninstall or one button), the Gmail read-only scope and the fact that
email bodies are processed locally and never stored, contact, and the change log.

---

## 7. Chrome Web Store listing

Requirements, each with where it lives in the repo:

| Requirement                                                                                                                       | Where                                                      |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Manifest: name, version, description under 132 chars, icons 16/48/128                                                             | `extension/manifest.json`                                  |
| Single purpose statement                                                                                                          | `store/listing.md`                                         |
| Permission justifications (each permission, one paragraph)                                                                        | `store/listing.md`                                         |
| Remove `<all_urls>` content script; keep `activeTab` + `scripting` for on-demand injection                                        | manifest change this turn                                  |
| Host permissions: reviewed, each justified; broad `https://*/*` is for fetching job descriptions and board APIs and is called out | `store/MANIFEST_REVIEW.md`                                 |
| Remote code: none (no `eval`, no remote scripts; the Claude bridge removed from the shipped build)                                | review                                                     |
| Privacy policy URL (GitHub Pages from `docs/`)                                                                                    | `docs/privacy.html`                                        |
| Data usage disclosures (Store "Privacy practices" form answers)                                                                   | `store/listing.md`                                         |
| Screenshots 1280x800 (at least 1, up to 5), small promo tile 440x280                                                              | `store/screenshots/` generated by `pnpm store:screens`     |
| Store description (short 132 chars, long)                                                                                         | `store/listing.md`                                         |
| Category, language, support email, website                                                                                        | `store/listing.md`                                         |
| Packaged zip of `extension/` only                                                                                                 | `pnpm store:pack` → `store/dist/job-applier-<version>.zip` |
| Developer account ($5 one-time), identity verification                                                                            | Savi, manually                                             |

Not done by the agent: creating the developer account, paying, uploading, publishing.

Firefox and Edge (Mar–May column, built early because it costs nothing): `scripts/pack.ts`
emits the Chrome zip, which Edge Add-ons accepts unchanged, and a Firefox zip whose manifest
swaps the service worker for an event page (`background.scripts` lists the files
`background.js` would `importScripts`), uses `options_ui`, and carries
`browser_specific_settings.gecko` with the add-on id, minimum version and Mozilla's
data-collection declaration (required: none; optional: the Gemini drafts and the usage
toggle). CI runs Mozilla's `addons-linter` on it and fails on errors. The code is identical
across the three browsers; every `chrome.*` API used is in Firefox's supported set.

---

## 8. Repo layout after this quarter

```
extension/            the shipped extension (manifest, legacy JS, html, icons, dist/)
extension/dist/       bundles built from src/ by esbuild (gitignored)
src/safety/           policy, gate, guard, review panel, undo        (TS, tested)
src/tools/            action schemas, registry, executor, planner    (TS, tested)
src/telemetry/        event schema, local queue, opt-in state        (TS, tested)
src/eval/             cost meter, scorer                             (TS, tested)
src/extension/        entry points bundled into extension/dist/      (TS)
eval/fixtures/        flows: page.html, expected.json, meta.json
eval/gen/             fixture generator from board specs
eval/run.ts           harness runner
eval/results/         latest.json plus timestamped runs
store/                listing text, manifest review, screenshots, packed zip
docs/                 privacy policy, landing page (GitHub Pages)
.github/workflows/    ci.yml: typecheck, lint, format check, unit tests, eval
```

Conventions (from `~/.claude/CLAUDE.md`): pnpm, TypeScript strict, ESLint flat config +
Prettier, Vitest for unit tests (happy-dom for DOM tests), Playwright for the harness,
conventional commits, MIT license. Legacy `extension/*.js` is linted with a relaxed config
and excluded from Prettier until each file is migrated; new code is never added to those
files except the minimal hooks into `dist/`.

---

## 9. Targets, Dec 2026 to Feb 2027

| Target (roadmap)                        | How it is measured                                                                                                            | Where the number lives                                   |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 200-flow harness at 85% task success    | `pnpm eval` success rate over all fixtures, injected mode, mock LLM; a second line with `--llm gemini` monthly                | README "Results", `eval/results/latest.json`, CI summary |
| Zero unconfirmed irreversible actions   | Harness `unconfirmedIrreversible` total, enforced as a CI failure; plus unit invariants 1 to 13                               | CI gate                                                  |
| 100 weekly active users                 | Opt-in telemetry `fill_completed` distinct installs per week; until the endpoint exists, Chrome Web Store "weekly users" stat | monthly build-in-public post                             |
| Under 5 cents per completed application | Mean `usd` on `submit_confirmed` events; harness p50 cost as the lab number                                                   | README, popup ledger                                     |
| Week-4 retention 40%                    | Cohort of installs by week, fraction with a `fill_completed` in week 4                                                        | telemetry dashboard (Feb)                                |

Milestones:

- Week of Dec 2: this spec, tooling, safety layer with tests, 20-flow harness, first numbers,
  store assets prepared. (This turn.)
- Dec 9 to 20: structured actions for fill paths on Greenhouse, Lever, Ashby; harness to 60
  flows; review panel polish; remove Claude bridge from the shipped build; telemetry queue.
- Dec 21 to Jan 10: Workday and iCIMS actions; harness to 120; landing page; submit listing
  for review; first 10 users from Penn.
- Jan 11 to 31: harness to 200; cost ledger in the popup; Gemini vs Claude Haiku routing
  experiment with cost and success per model; 50 users.
- Feb: retention work (follow-up reminders, inbox sync), 100 WAU, publish benchmark v0 with
  the fixture format documented so others can add flows.

---

## 10. Out of scope this quarter

- Billing, paid tier, Stripe (Mar to May; needs an account, see HANDOFF.md).
- ~~Firefox and Edge builds (Mar to May).~~ Done early, section 7.
- LLM-driven planning of which actions to take; this quarter the planner is rule-based and
  the LLM only writes text.
- ~~Tasks beyond job applications (Jun to Aug).~~ Started: the same engine and gate run on
  generic web forms. Three curated flows (contact form, appointment booking with a non-form
  "Confirm booking" control, membership renewal with forbidden card fields and a "Renew and
  pay" control) pass at 100%; `isSubmitLike` now also gates pay / order / checkout / book /
  renew wording. Scheduling and renewals on real sites still need recordings.
- ~~Data deletion flow, security policy, support process (Jun to Aug).~~ Done early: Options →
  Your data (export everything, disconnect Gmail with token revocation, delete everything;
  verified in the real Options page), `SECURITY.md` with the one-paragraph threat model and
  `pnpm audit --prod` in CI, `SUPPORT.md` plus issue and PR templates.
- Scraping login-gated boards (LinkedIn Easy Apply, Jobright). LinkedIn automation stays
  excluded for account-safety reasons.
- Full TypeScript migration of `dashboard.js` and the feed. They work; they are not the
  product's risk.
- A telemetry backend. Events queue locally with export.
- ~~Public benchmark leaderboard and external submissions (Mar to May).~~ Done early, 5.5.
- ~~Shareable application summaries (Mar to May growth loop).~~ Done early: `src/share/summary.ts`,
  popup "Share this week"; counts and board families only, employer names opt-in in the text,
  never on the image; `share_created` event carries kind and a count.
- Mobile.

---

## 11. Risks

- **Fixture drift.** Reconstructed pages diverge from live boards. Mitigation: gap log from
  real use feeds new fixtures weekly; monthly manual run of 10 live pages with the extension
  loaded (no submit) to spot-check.
- **Store review rejects broad host permissions.** Mitigation: justification text ready;
  fallback plan is `optional_host_permissions` requested when the user first fetches a
  description, documented in `store/MANIFEST_REVIEW.md`.
- **LLM cost or quota.** Free Gemini tier is per-key and per-day; paying users need a paid
  key. Mitigation: cost ledger from day one; routing experiment in January.
- **Wrong submit is existential.** One confirmed-but-wrong submission is a bad review; one
  unconfirmed submission ends the product. Mitigation: the two-layer gate, the audit log,
  and the harness assertion that fails CI.
- **Leaked key in git history.** The first commit contains a Gemini key. It must be revoked in
  AI Studio today. History rewriting is not worth it once the key is dead.
