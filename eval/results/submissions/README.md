# Benchmark submissions

`index.json` feeds the public leaderboard at https://savi-swar.github.io/job-applier/benchmark.html.
One entry per agent and version. All entries so far are from this repository's own agent.

## Submit your agent

1. Fork the repo at the commit whose fixtures you ran against (the entry records it).
2. Make your agent drive the harness: either load it as the extension under test, or implement
   the `__japMock`-compatible page interface the runner talks to (`eval/run.ts`,
   `eval/chrome-mock.ts`). The scorer only looks at the DOM afterwards.
3. Run both sets: `pnpm eval` and `pnpm eval:matrix` (the mock LLM is deterministic; if you
   use a real model, say so with `--llm` and the entry will show it).
4. `pnpm bench:submit -- --agent <name> --by <github-login> --link <https repo or write-up>`
5. Open a pull request that changes only `index.json`. CI validates the entry (counts only,
   no free text, no duplicate agent@version). Reviewers will re-run your agent before merging.

Ranking: no unconfirmed irreversible actions first, then success rate on the larger set, then
field accuracy, then cost per flow. Fixtures are reconstructions of board layouts, not real
employer pages, and the mock LLM answers from the profile; read the README "Limits" section
before quoting any number.
