# Manifest review (2026-12-02)

Reviewed `extension/manifest.json` against the Chrome Web Store program policies and the
MV3 requirements. Changes made this turn, and what remains.

## Changed

| Item                           | Before                              | After                          | Why                                                                                                                                                                                                                           |
| ------------------------------ | ----------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                         | "Job Applier (personal)"            | "Job Applier"                  | Store name.                                                                                                                                                                                                                   |
| `version`                      | "1.0"                               | "2.0.0"                        | Semver; matches `package.json`.                                                                                                                                                                                               |
| `description`                  | "...from my profile..."             | 110-char product description   | Store requires ≤132 chars, no first person.                                                                                                                                                                                   |
| Content script on `<all_urls>` | Injected `content.js` on every page | Removed                        | Triggered the "read and change all your data on all websites" warning and reviewer scrutiny. The popup injects on demand via `activeTab` + `scripting`, which the README already described as the behaviour on unknown sites. |
| Content scripts on ATS hosts   | `content.js`                        | `dist/safety.js`, `content.js` | The safety runtime (confirm gate, submit guard, review panel) must load before the engine.                                                                                                                                    |

## Reviewed and kept, with justification in `store/listing.md`

- `host_permissions: https://*/*`. Needed for "Analyze posting" (fetch any posting URL) and
  the public board APIs. Reviewers accept this with a clear justification; if they push back,
  the fallback is `optional_host_permissions` requested on first use of Analyze, plus an
  explicit list of board API hosts. Estimated 2 hours.
- `identity`, `accounts.google.com`, `googleapis.com`: Gmail read-only OAuth, user-initiated.
- `http://127.0.0.1/*`: local developer bridge and the dev status page. Off by default
  (`settings.claudeBridge`). Can be dropped from the store build if a reviewer objects.
- `unlimitedStorage`: resumes as data URLs.
- `downloads`: backups to a subfolder of Downloads, user-visible.

## Still to do before or shortly after publish

1. **Remove `claude-bridge.js` from the package.** `pnpm store:pack` already excludes it.
2. **Status page content script** (`http://127.0.0.1/__job-applier-status*`): developer-only.
   Harmless, but remove from the store build in the next release.
3. **Icons**: 16/48/128 PNGs exist. Add a 32 for Windows high-DPI toolbars (optional).
4. **`options_page` → `options_ui`** with `open_in_tab: true` for the modern embed (optional).
5. **CSP**: MV3 default applies; no inline scripts in extension pages were found. Re-check
   after the dashboard migration.
6. **Remote code**: none. `eval()` and `new Function` are absent from `extension/`.
   (The harness uses `new Function` in the test runner only.)

## Permissions warning the user will see at install

"Read and change all your data on all websites" (from `https://*/*`), "Read your browsing
history" is not triggered (no `tabs` permission). If the broad host permission is moved to
optional, the install warning drops to the ATS domains only.
