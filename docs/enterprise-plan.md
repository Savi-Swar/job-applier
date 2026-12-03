# Team and enterprise plan (proposal)

Status: a proposal, not a product. Nothing here is built or priced in the extension; the
owner decides whether to pursue it (HANDOFF.md section 5 covers the billing account it
would need). It exists so the roadmap row "enterprise or team plan" has a concrete shape to
accept or reject.

## Who would buy it

- **University career centers and bootcamps** that help cohorts apply at volume and want
  every submission reviewed by the student, with proof.
- **Outplacement and staffing firms** whose coordinators prepare applications on behalf of
  candidates and need an audit trail of what was filled and who confirmed.
- **Internal talent teams** using the adjacent-task mode for vendor forms, renewals and
  registrations, where the gate's "nothing irreversible without a click" is the point.

## What changes versus the free extension

| Capability    | Free                             | Team / enterprise                                                                 |
| ------------- | -------------------------------- | --------------------------------------------------------------------------------- |
| Profiles      | One, local                       | Shared answer banks per team, candidate profiles stay on the candidate's device   |
| Audit trail   | Per-browser gate log, exportable | Signed audit export per application (who confirmed, when, which fields, which AI) |
| Policy        | Fixed irreversible set           | Admin-set allow/deny per board, per action kind, mandatory review for AI drafts   |
| Model routing | Cost or quality switch           | Organisation key pool, routing by budget, per-seat caps                           |
| Telemetry     | Opt-in, local                    | Opt-in to an organisation endpoint the org runs (schema unchanged, counts only)   |
| Benchmark     | Public harness                   | Private fixture packs recorded from the org's own target boards, run in their CI  |
| Support       | GitHub issues                    | Named contact, 2-business-day response, incident notifications                    |
| Data          | Never leaves the browser         | Same; the org endpoint receives counts, never field values                        |

The architectural constraint that makes this honest: the product has no server today, and
the team plan does not add one that holds candidate data. Everything org-side is counts,
policy and keys.

## What it would take to build

1. Policy file: a JSON the admin distributes (managed storage in Chrome, `storage.managed`)
   that the gate reads: boards allowed, action kinds requiring review, AI drafting on/off.
   Two weeks; policy is already a frozen set in `src/safety/policy.ts`, this layers an
   admin-tightening on top (it can only remove permissions, never add).
2. Signed audit export: the gate log plus a hash chain, exported as JSON; verification
   script in the repo. One week.
3. Key pool and budgets: the existing comma-separated key pool, plus per-day caps read
   from the policy file. One week.
4. Org telemetry endpoint: the queue already exists; add an endpoint URL in the policy file
   and the consent screen. One week, plus the org's own receiver.
5. Billing: Stripe Payment Links for seats; entitlement is a signed token checked
   client-side. Needs the owner's account (HANDOFF.md section 5). One week.

Roughly six weeks of engineering, no new infrastructure the org does not already run.

## Pricing to test (not set)

- Team: per seat per month, in the range of a lunch, annual billing, 10-seat minimum.
- Enterprise: per seat with the private fixture packs and named support, annual contract.
- Free stays free and feature-complete for an individual; the paid tiers sell policy,
  audit and support, not safety. Safety is never a paid feature.

## Open questions for the owner

- Whether to pursue revenue at all before the benchmark has external submissions.
- Whether managed-storage policy is enough for the first customers or whether they will
  require SSO (which would need a server).
- Which two prospective customers to interview before building anything above.
