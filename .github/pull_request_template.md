## What and why

<!-- One paragraph. Link the issue if there is one. -->

## Checklist

- [ ] `pnpm check` passes locally (the pre-push hook runs it; `pnpm install` installs the hook).
- [ ] Engine change: a flow in `eval/gen/flows.ts` reproduces the bug, `pnpm eval:gen` output is committed, and `pnpm eval` passes.
- [ ] No new code path activates a submit control outside `ConfirmGate.perform` (DESIGN.md 3).
- [ ] No free-text field added to telemetry (`src/telemetry/events.ts`).
- [ ] Numbers in README come from `eval/results/latest.json` / `matrix-latest.json`.
- [ ] Benchmark submission: only `eval/results/submissions/index.json` changed, entry built with `pnpm bench:submit`.
