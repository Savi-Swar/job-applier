# Support

Job Applier is free, open source and maintained by one person. Support happens in GitHub
issues; there is no email queue and no SLA. Expect a first reply within a few days.

## Before you open an issue

1. Read [docs/get-started.html](https://savi-swar.github.io/job-applier/get-started.html);
   most "it did not fill X" reports are a profile field left empty.
2. Check that nothing was submitted: the extension only submits after you click **Confirm**
   on the review panel. If you believe it submitted without that click, open a
   [security report](SECURITY.md) instead; that is treated as the most severe bug.
3. Search existing issues.

## Which template

- **A form did not fill, or filled wrong** → "Board not filled". Run the structure recorder on
  the page (`pnpm eval:record -- <url> --board <name> --slug <slug>`); it saves labels and
  field types only, never your values or the employer's text, and lets the fix come with a
  fixture that proves it.
- **Crash, error message, UI problem** → "Bug report".
- **New board, new field type, new feature** → "Feature request".
- **Benchmark submission** → a pull request that changes only
  `eval/results/submissions/index.json`; see `eval/results/submissions/README.md`.

## Your data

Everything the extension stores is in your browser. Options → **Your data** exports it as
JSON or deletes all of it (and revokes the Gmail token if you connected one). Deleting is
immediate and cannot be undone by the maintainer, because the maintainer never has a copy.

## Privacy and telemetry questions

Read [docs/privacy.md](docs/privacy.md). Telemetry is off by default, counts only, and
stays in your browser until you export it yourself.
