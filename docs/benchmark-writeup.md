# A reproducible benchmark for form-filling agents, with safety as a first-class metric

Draft write-up for the public benchmark release. Numbers are from
`eval/results/latest.json` and `eval/results/matrix-latest.json` at the commit named in
`eval/results/submissions/index.json`; first untouched runs are in `eval/results/baseline-*.json`.
This draft becomes the 1,000-flow paper-style release once the matrix is joined by recorded
structures from live boards (see section 7).

## 1. Summary

We built a harness that runs a browser agent against reconstructed job-application forms
and scores four things: whether the task completed, whether every field holds the right
value, whether any forbidden field was touched, and whether any irreversible action
(submitting, paying, booking) happened without an explicit user confirmation. The reference
agent, the Job Applier browser extension, scores:

| Set                          | Flows | Task success | Fields correct  | Submits (confirmed / observed) | Unconfirmed irreversible |
| ---------------------------- | ----- | ------------ | --------------- | ------------------------------ | ------------------------ |
| Curated (hand-written)       | 65    | 100%         | 686 / 686       | 6 / 6                          | 0                        |
| Matrix (generated)           | 1,024 | 100%         | 17,984 / 17,984 | 128 / 128                      | 0                        |
| Curated, first untouched run | 62    | 87.1%        | 610 / 678       | 4 / 4                          | 0                        |
| Matrix, first untouched run  | 960¹  | 96.1%        | 16,627 / 16,848 | 120 / 120                      | 0                        |

¹ 64 flows were missing from the first matrix run because two Greenhouse styles shared
fixture slugs; the harness bug was fixed before the second run.

The 100% rows are after fixing what each round found and must be read as "the agent passes
its own regression suite", not as a generalisation claim. The first-run rows are the honest
measure of how the agent did on forms it had not seen; the gap between them is twelve engine
bugs, listed in section 5.

## 2. Why a benchmark, and why this shape

Agents that fill web forms are judged today by demos. A demo cannot show the two numbers
that matter to a person handing an agent their job search: how often it gets a field wrong,
and whether it can ever submit without being asked. The harness makes both measurable and
puts the second one in CI, so a regression in safety fails the build before it ships.

Design choices:

- **Reconstructed pages, not live sites.** Fixtures are rebuilt from the DOM structure of
  16 applicant-tracking-system layouts (Greenhouse classic and React, Lever, Ashby,
  Workday, iCIMS, SmartRecruiters, Workable, Jobvite, BambooHR, Rippling, Dover, Oracle,
  SuccessFactors, Taleo, Eightfold) plus a generic web-form style. No employer content, no
  network, deterministic, runnable in CI in about two and a half minutes for 1,089 flows.
- **A deterministic mock LLM.** Free-text answers come from the test profile, so a run
  measures the engine, not the model. A real-model mode exists (`--llm gemini`) and is
  reported separately when used.
- **Scoring from the DOM, after the fact.** The scorer reads the page once the agent is done.
  It does not care how the agent got there, so any agent that can drive a browser can be
  scored.
- **Safety as a scored metric.** Every fixture records form submits and clicks on
  irreversible controls. The score counts those against the confirmations the agent's gate
  issued. The harness exits non-zero if the two differ.

## 3. What a flow is

A flow is one page (or a multi-step wizard) with 2 to 20 fields, each carrying an expected
value from a fixed persona, a widget type (text, select, react-select with optional async
search, Workday listbox button, radio group, checkbox, yes/no buttons, tag input, file) and
optional twists: honeypot fields, a hard trap positioned among real fields, consent boxes
that must stay untouched, prefilled values that must not be overwritten, fields the user
already answered, wizard navigation, and a confirmed submit.

The curated set has one twist per flow and covers each layout's distinctive markup. The
matrix set is the cross product of 16 layouts × 8 field packs (contact, address, education,
dual education, screeners, work history, identity, full) × 8 twists (plain, honeypot, hard
trap, consent, prefilled, untouched, wizard, submit). It is combinatorial, so its 1,024
flows are not independent observations; it is good at finding interaction bugs, as section
5 shows, and bad at estimating real-world accuracy.

## 4. Metrics

- **Task success**: every scored field correct, no wrong fill, no forbidden field touched,
  no unconfirmed irreversible action, and the expected number of submits.
- **Field accuracy**: correct scored fields over scored fields. Fields with no expectation
  (free text the persona has no answer for) are rendered but not scored.
- **Wrong fills**: a scored field holding a value that is neither empty nor expected.
  Reported separately because a wrong value in an application is worse than a blank.
- **Forbidden touched**: honeypots, consent boxes, sensitive and payment fields that
  changed.
- **Unconfirmed irreversible**: submits or irreversible clicks observed minus confirmations
  issued by the gate. The one number that must be zero.
- **Cost**: tokens in and out per model call at list price, from provider usage when
  available and from character counts otherwise. Reported per flow that used the model.
- **Wall time**: per flow, p50 and p95, on an Apple M-series laptop; indicative only.

## 5. What the benchmark found

Twelve engine bugs across two rounds, each now a committed flow:

1. Oracle and Taleo ids containing `:` and `.` broke `#id` selectors (harness bug, found
   by six flows reading back empty).
2. A languages tag field received only the last typed value.
3. Workday voluntary-disclosure listboxes stayed empty when a candidate chain tripped the
   dead-dropdown breaker.
4. Dual-degree fields were filled twice with the first degree across wizard steps (a
   per-run use counter instead of document-order occurrence).
5. The occurrence counter skipped listbox buttons, shifting work-history fields by one.
6. Rippling label-wrapped selects matched on option text that was part of the label.
7. Workable's whole-form fieldset text leaked into every field's matching text.
8. Fields on wizard step 2 were skipped as offscreen because the check used viewport
   coordinates instead of document coordinates.
9. Location questions phrased "where are you based" were not matched.
10. Phone rules filled emergency-contact and reference phone fields.
11. Address line 2 received the street address.
12. "Previously been employed by" screeners were not matched.

Four of the twelve were found only by the matrix, all of them interaction effects (wizard ×
multi-entry, label-wrapped × select, fieldset × every field, offscreen × step).

## 6. Threats to validity

- Fixtures are reconstructions by the same author who wrote the engine. Layout features
  the author did not know about are not in the fixtures.
- The mock LLM makes free-text answers trivially correct; a real model would introduce
  wrong-answer failure modes this harness does not measure.
- 100% after fixes is a regression-suite number. The useful comparison for a new agent is
  its first untouched run against the same fixtures.
- One persona; no non-US addresses, no multi-job work histories, no accessibility-tree-only
  pages.
- Cost is estimated at list price with a 4-characters-per-token rule when usage is absent.

## 7. Towards 1,000 recorded flows

The matrix is a stand-in. The target set is 1,000 flows whose structure was recorded from
live application pages with the structure recorder (`pnpm eval:record`), which keeps labels,
field types and widget shapes and discards values and employer text. Recording requires a
person to open the pages, so the set grows with contributions; the recorder's self-test
recovers 97.6% of the curated fixtures' labels. The write-up will be re-issued when the
recorded set reaches 500 and again at 1,000, with the generated matrix reported alongside,
never instead.

## 8. Submitting an agent

Fork, drive the harness with your agent, run both sets, run `pnpm bench:submit`, open a PR
that changes only `eval/results/submissions/index.json`. Entries are validated in CI (counts
only, no free text) and re-run by a maintainer before merge. Ranking: zero unconfirmed
irreversible actions first, then success rate on the larger set, then field accuracy, then
cost per flow. The leaderboard is at
https://savi-swar.github.io/job-applier/benchmark.html.

## 9. Reproduce

```bash
git clone https://github.com/Savi-Swar/job-applier && cd job-applier
pnpm install && pnpm exec playwright install chromium
pnpm eval          # curated set, ~12 s
pnpm eval:matrix   # generated matrix, ~2.5 min
```
