# HANDOFF: the things only Savi can do

Everything else in this repo is done by the agent sessions and verified by CI. These
need your own accounts or your money, so they are written here as exact steps and left
alone. Nothing below has been started; no account, upload or payment has been made.

Cost total: **$5 one time** (Chrome Web Store developer registration). Everything else is $0;
Stripe (section 5) is per-transaction only and optional.

## 1. Revoke the Gemini API key that was committed in `f30fd7c`

The key is blank in HEAD but still readable in git history. Revoking makes the history
harmless; rewriting history is optional.

1. Open https://aistudio.google.com/app/apikey (same Google account you used for Gemini).
2. Find the key that starts with the same characters as the one in the old commit. To see it:

```bash
git -C ~/Projects/job-applier show f30fd7c | grep -n "AIza" | head -3
```

3. Click the trash icon on that key, confirm **Delete**.
4. If the key does not appear there, it is a Cloud project key: open
   https://console.cloud.google.com/apis/credentials, pick the project, find the key under
   **API Keys**, click **Delete**.
5. Create a fresh key (**Create API key**) and paste it into the extension at
   Options → Gemini API key. Never put it in a file inside the repo; `.env` is gitignored
   if you need it for `pnpm eval -- --llm gemini`.

Optional, only if you want the key gone from history too (rewrites `master`; anyone with a
clone has to re-clone):

```bash
brew install git-filter-repo
```

```bash
cd ~/Projects/job-applier && git filter-repo --replace-text <(echo 'regex:AIza[0-9A-Za-z_-]{35}==>REDACTED') --force && git push --force origin master
```

## 2. Chrome Web Store: register ($5), upload, submit for review

Prepared for you: `store/listing.md` (every field, paste-ready), `store/MANIFEST_REVIEW.md`
(permission justifications the review form asks for), `store/screenshots/` (4 screenshots
at 1280×800 and the 440×280 promo tile), and the packer.

1. Build the zip:

```bash
cd ~/Projects/job-applier && pnpm install && pnpm build && pnpm store:pack
```

Output: `store/dist/job-applier-2.1.0.zip`.

2. Open https://chrome.google.com/webstore/devconsole, sign in with the Google account you
   want to publish under (this is public as the publisher).
3. Accept the Developer Agreement, pay the **$5 one-time registration fee** (card, Google
   Pay). Verify the contact email when prompted.
4. Click **New item** → upload `store/dist/job-applier-2.1.0.zip`.
5. **Store listing** tab: paste from `store/listing.md` in order (Name, Summary, Category,
   Language, Detailed description). Upload the 4 screenshots and the promo tile from
   `store/screenshots/`.
6. **Privacy** tab: single-purpose statement and permission justifications are in
   `store/MANIFEST_REVIEW.md` (one paragraph per permission; copy each). Privacy policy
   URL: `https://savi-swar.github.io/job-applier/privacy.html` (needs step 3 below first).
   Data usage: tick "Personally identifiable information", "Authentication information"
   (Gmail token), "Web history" is **not** collected; certify the three disclosures.
7. **Distribution** tab: Public, all regions, free.
8. **Submit for review**. Typical review time is 1 to 3 days for a first submission with
   broad host permissions; expect one round of questions about `identity` and
   `https://*/*`. The answers are in `store/MANIFEST_REVIEW.md`.
9. When it is live, put the store URL into `docs/index.html` (the "coming soon" line) and
   `README.md`, and the agent session can take it from there.

## 3. Enable GitHub Pages from `docs/`

This publishes the landing page, onboarding guide and privacy policy at
`https://savi-swar.github.io/job-applier/`. It is free and reversible.

Either click: repo → **Settings** → **Pages** → Source: **Deploy from a branch** → Branch
`master`, folder `/docs` → **Save**. Or run:

```bash
gh api -X POST repos/Savi-Swar/job-applier/pages -f "source[branch]=master" -f "source[path]=/docs"
```

Check after a minute:

```bash
curl -sI https://savi-swar.github.io/job-applier/privacy.html | head -1
```

## 4. Firefox Add-ons (free) and Microsoft Edge Add-ons (free): register, upload

Both stores take the packages CI builds (`store-packages` artifact on every green run, or
`pnpm store:pack:all` locally). Neither charges a fee. Both need an account in your name.

**Firefox** (`store/dist/job-applier-2.1.0-firefox.zip`, passes `web-ext lint` with 0 errors):

1. Open https://addons.mozilla.org/developers/ and sign in with a Firefox Account (free).
2. **Submit a New Add-on** → **On this site** → upload the `-firefox.zip`.
3. The form asks for the **data collection** declaration. The manifest already declares:
   required **none**; optional **personally identifying info**, **website content**
   (both only when the user adds their own Gemini key and asks for a draft) and
   **technical and interaction data** (only when the usage-statistics toggle is on). Confirm
   that this matches your reading of the privacy policy, or edit the lists in
   `scripts/pack.ts` (`data_collection_permissions`) and rebuild.
4. Listing text: reuse `store/listing.md`; screenshots from `store/screenshots/`. Privacy
   policy URL as for Chrome.
5. Submit. AMO reviews source for minified files: if asked for sources, point at the GitHub
   repo (everything in `dist/` is built by `pnpm build` from `src/`).

**Edge** (uses the Chrome zip, `store/dist/job-applier-2.1.0.zip`):

1. Open https://partner.microsoft.com/dashboard/microsoftedge/overview, sign in with a
   Microsoft account, register as an Edge Add-ons developer (free; company or individual).
2. **Create new extension** → upload the Chrome zip → fill the listing from
   `store/listing.md` → **Publish**. Review usually takes up to 7 business days.

The Firefox build differs from Chrome only in its manifest (event-page background, `options_ui`,
`browser_specific_settings`); the code is identical. One caveat: Firefox asks the user to grant
host permissions after install (MV3 host permissions are optional there), so the onboarding
guide tells Firefox users to allow the job-board sites when prompted.

## 5. Billing for a paid tier (Mar–May): Stripe account, when you want it

Not started; nothing in the extension charges anyone. The free path keeps every feature free
and the roadmap's paid tier is a decision for you. When you decide to add one:

1. Create a Stripe account at https://dashboard.stripe.com/register (free to open; Stripe
   takes 2.9% + 30¢ per card payment in the US; no monthly fee). Finish identity and bank
   verification yourself.
2. Create one product ("Job Applier Pro", monthly price) and a Payment Link for it
   (Products → Add product → Create payment link). Payment Links need no server.
3. Paste the Payment Link URL into Options → "Upgrade" when that card exists. The agent will
   add the card, an entitlement check (a signed token you issue from a Stripe webhook), and
   the gating of Pro features only after you confirm the price and the feature split in
   writing in this file. Until then everything stays free and there is no "Pro" in the UI.

The one piece that needs hosting is the webhook that turns a Stripe event into an
entitlement. Free options when reached: a Cloudflare Worker (free tier, 100k requests/day)
or a GitHub Pages-hosted static key list refreshed by a GitHub Actions cron. Both are $0 and
will be proposed here with exact steps when you give the go-ahead.

## 6. Branch protection on `master` (free, two minutes)

The pre-push hook keeps pushes from this machine green; branch protection makes GitHub
refuse red merges from anyone. Repo → **Settings** → **Branches** → **Add branch ruleset**:
target `master`, tick **Require status checks to pass** and pick the four CI jobs
(`typecheck, lint, format, unit tests`, `eval harness (mock LLM)`,
`matrix benchmark (generated flows, mock LLM)`, `store packages …`), tick **Block force
pushes**. Or:

```bash
gh api -X PUT repos/Savi-Swar/job-applier/branches/master/protection -H "Accept: application/vnd.github+json" --input - <<'JSON'
{"required_status_checks":{"strict":true,"contexts":["typecheck, lint, format, unit tests","eval harness (mock LLM)","matrix benchmark (generated flows, mock LLM)","store packages (Chrome/Edge zip, Firefox zip + Mozilla linter)"]},"enforce_admins":false,"required_pull_request_reviews":null,"restrictions":null,"allow_force_pushes":false}
JSON
```

## 7. Things that need a public act by you

The agent never posts, messages or recruits on your behalf. These roadmap rows wait on you:

| Roadmap row                              | What you do                                                                                                 | What is ready                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Public benchmark release                 | Post the write-up and the leaderboard link where agent builders read (HN, a Discord, your own feed)         | `docs/benchmark-writeup.md`, `docs/benchmark.html` (needs Pages, step 3) |
| 3 external benchmark submissions         | Invite two or three agent authors to run `pnpm bench:submit` and open a PR; re-run their agent before merge | `eval/results/submissions/README.md`, validator in CI                    |
| Two external contributors merging weekly | Label a few issues `good first issue` from the list in `CONTRIBUTING.md`; review PRs                        | CONTRIBUTING.md, issue templates, PR template                            |
| Harness to 500 then 1,000 recorded flows | Open application pages while signed in where needed and run `pnpm eval:record` on each; commit the JSON     | recorder, generator renders `eval/recorded/*.json`, self-test 97.6%      |
| Weekly actives, retention, MRR           | Publish the store listings (steps 2 and 4); decide on the paid tier (step 5 and `docs/enterprise-plan.md`)  | telemetry opt-in with export; no server, so WAU is counted by the stores |
| Monthly build-in-public posts, one talk  | Write and post; the numbers are in README "Results"                                                         | README, write-up                                                         |
| Fundraise vs bootstrap vs sell           | Your call, with real numbers                                                                                | nothing to prepare until there are users                                 |

## Backlog status (2026-12-03, end of the agent's pass)

Every row of roadmap section 5 that can be built without users, money, accounts or a
public act is built and green on CI: safety gate and tool layer (all fills), 65 curated +
1,024 matrix flows, telemetry opt-in, cost per task, model routing, Firefox/Edge packages,
benchmark page and leaderboard with validated submissions, shareable summaries, data
export/deletion, security policy and controls page, incident and support process, adjacent
web tasks behind the same gate, contributor docs, benchmark write-up draft, enterprise
plan proposal, store assets for three stores. What remains is in sections 1 to 7 above.

## Things that were NOT done because they cost money or need an account

| Roadmap item                       | Why it is here                             | Free path taken instead                                             |
| ---------------------------------- | ------------------------------------------ | ------------------------------------------------------------------- |
| Telemetry endpoint                 | needs hosting with an HTTPS endpoint       | events queue locally; Options has Export and Delete; policy says so |
| Real-site eval recordings          | would load employer pages during a session | structure recorder (`pnpm eval:record`) runs against pages you open |
| Billing / paid tier (Mar–May)      | Stripe account, tax identity, your pricing | nothing built; steps in section 5, waiting on your decision         |
| Firefox / Edge store accounts      | accounts in your name (both free)          | packages built and linted in CI; steps in section 4                 |
| Custom domain for the landing page | domain registration                        | GitHub Pages default URL                                            |

## Agent prompts that still need a click (bypass permissions on)

None observed in this session. If one appears it will be listed here with the command.
