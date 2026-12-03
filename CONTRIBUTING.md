# Contributing

Thanks for looking. The project is small enough that one good pull request changes it. Read
[DESIGN.md](DESIGN.md) section 3 before anything else: the safety model is the product, and
no contribution that weakens it is merged, however useful.

## Setup

```bash
git clone https://github.com/Savi-Swar/job-applier && cd job-applier
pnpm install                    # also installs the git hooks (.githooks)
pnpm exec playwright install chromium
pnpm check                      # typecheck, lint, format check, unit tests
pnpm eval                       # 62 curated flows against the built extension
```

Load the extension from `extension/` with "Load unpacked" to try it. `pnpm build` after
every change to `src/`.

## What a change needs

| Change                            | Needs                                                                                                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine fix (a field filled wrong) | A flow in `eval/gen/flows.ts` that fails before and passes after; `pnpm eval:gen` output committed; `fix(engine)` commit separate from `feat(eval)`                  |
| New board layout                  | A `StyleName` in `eval/gen/spec.ts`, markup in `eval/gen/render.ts`, three flows, a `STYLES` entry in `eval/gen/matrix.ts`, host pattern in `src/telemetry/board.ts` |
| New action kind                   | Entry in `src/safety/policy.ts` (irreversible kinds only grow), schema variant, executor, tests in `src/tools`, DESIGN.md 3.2 row                                    |
| Telemetry field                   | Enum or count only, in `src/telemetry/events.ts`; the privacy test fails on free text; a line in `docs/privacy.md`                                                   |
| Anything in `extension/*.js`      | Minimal; new logic goes in `src/` and is bundled. The legacy files are excluded from Prettier on purpose                                                             |
| Benchmark submission              | Only `eval/results/submissions/index.json`, produced by `pnpm bench:submit`; see `eval/results/submissions/README.md`                                                |

Every push must be green: the pre-push hook runs `pnpm check` and the build. CI adds the
curated eval, the 1,024-flow matrix, the store packaging and a dependency audit.

## Rules that are not negotiable

- Nothing activates a submit control outside `ConfirmGate.perform`. The harness fails CI if
  a submit lands without approval, and a reviewer will ask you to remove the path anyway.
- Fixtures contain no real employer content; expected values come from `eval/profile.ts`.
- No secrets in the repo. `.env` is gitignored.
- No code that automates login-gated boards (LinkedIn Easy Apply and similar).

## Good first contributions

- Record the structure of a board layout the fixtures do not cover yet
  (`pnpm eval:record -- <url> --board <name> --slug <slug>`), open a "Board not filled" issue
  with the JSON, or a PR that adds it to `eval/recorded/` and regenerates fixtures.
- A flow that reproduces a wrong fill you saw, even without the fix.
- A `by-board` breakdown or chart on `docs/benchmark.html`.
- Porting one of the remaining `content.js` helpers (field matching, wizard navigation) to
  `src/` with tests, keeping `pnpm eval` at 62/62.

## Review and merge

One maintainer approves. Expect questions about safety first, correctness second, style
last. Squash merges, conventional commit titles (`feat(eval): …`, `fix(engine): …`).
