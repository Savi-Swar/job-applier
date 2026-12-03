# Security controls (SOC 2-lite)

A one-person project cannot be SOC 2 audited, but it can run the controls an auditor would
look for and show the evidence. This page lists each control, how it is implemented here,
and where the evidence lives. Items marked **owner** need an account action by the repository
owner and are listed with exact steps in HANDOFF.md.

## Change management

| Control                                   | Implementation                                                                                             | Evidence                                 |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Every change is tested before it lands    | Pre-push hook runs typecheck, lint, format, unit tests, build; CI re-runs them plus two eval sets          | `.githooks/`, `.github/workflows/ci.yml` |
| Safety invariants cannot regress silently | `IRREVERSIBLE` set is frozen; registry wraps every irreversible kind; harness fails on unconfirmed submits | `src/safety/*.test.ts`, eval CI job      |
| Reviewed merges                           | PR template with the safety checklist; one approving review                                                | `.github/pull_request_template.md`       |
| Protected default branch                  | **owner**: branch protection on `master` (required checks, no force push)                                  | HANDOFF.md                               |
| Signed or attributed commits              | Conventional commits with co-author lines; **owner** may enable signature requirement                      | `git log`                                |

## Access and secrets

| Control                       | Implementation                                                                                      | Evidence                               |
| ----------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------- |
| No secrets in the repository  | `.env` gitignored; API key lives in `chrome.storage.local`; the one historical leak is tracked      | `.gitignore`, HANDOFF.md section 1     |
| Least privilege for the agent | Content scripts run only on listed job-board hosts; other sites need a click (`activeTab`)          | `extension/manifest.json`              |
| Third-party access is scoped  | Gmail: read-only scope, user-initiated, revocable from Options                                      | `docs/privacy.md`, Options → Your data |
| Dependency hygiene            | `pnpm audit --prod --audit-level high` in CI; pinned lockfile; shipped bundles have no runtime deps | CI "check" job                         |

## Data handling

| Control                | Implementation                                                                           | Evidence                                     |
| ---------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| Data inventory         | Privacy policy lists every stored key category and every destination                     | `docs/privacy.md`                            |
| Deletion on request    | Self-service: Options → Your data → Delete everything (storage, alarms, Gmail grant)     | Verified in Chromium; `extension/options.js` |
| Export on request      | Options → Your data → Export everything (JSON)                                           | same                                         |
| Telemetry minimisation | Counts and enums only; validator rejects free text; opt-in; local until the user exports | `src/telemetry/events.ts` and tests          |
| No server-side data    | There is no backend; nothing to breach centrally                                         | architecture, DESIGN.md 6                    |

## Monitoring and response

| Control                 | Implementation                                                                  | Evidence                   |
| ----------------------- | ------------------------------------------------------------------------------- | -------------------------- |
| Audit log of risky acts | Gate audit log per page; exportable with user data                              | `src/safety/gate.ts`       |
| Incident process        | Severity levels, steps, write-up template                                       | `docs/incident-process.md` |
| Vulnerability intake    | Private advisories; 72 h acknowledgement target                                 | `SECURITY.md`              |
| Availability            | Not applicable: the product runs in the user's browser; GitHub Pages hosts docs | n/a                        |

## Gaps, stated plainly

- No independent review has been performed. The threat model is the author's.
- Branch protection and signed commits are not enabled until the owner clicks.
- The extension cannot verify the integrity of the page it runs on; the gate limits what a
  hostile page can make the agent do, it cannot stop the page from lying in its labels.
- No formal access reviews, because there is one maintainer. The day a second maintainer
  joins, this page gets an access list and a quarterly review date.
