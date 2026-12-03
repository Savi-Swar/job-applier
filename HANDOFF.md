# HANDOFF: the things only Savi can do

Everything else in this repo is done by the agent sessions and verified by CI. These three
need your own accounts or your money, so they are written here as exact steps and left
alone. Nothing below has been started; no account, upload or payment has been made.

Cost total: **$5 one time** (Chrome Web Store developer registration). Everything else is $0.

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

Output: `store/dist/job-applier-2.0.0.zip`.

2. Open https://chrome.google.com/webstore/devconsole, sign in with the Google account you
   want to publish under (this is public as the publisher).
3. Accept the Developer Agreement, pay the **$5 one-time registration fee** (card, Google
   Pay). Verify the contact email when prompted.
4. Click **New item** → upload `store/dist/job-applier-2.0.0.zip`.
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

## Things that were NOT done because they cost money or need an account

| Roadmap item                       | Why it is here                             | Free path taken instead                                             |
| ---------------------------------- | ------------------------------------------ | ------------------------------------------------------------------- |
| Telemetry endpoint                 | needs hosting with an HTTPS endpoint       | events queue locally; Options has Export and Delete; policy says so |
| Real-site eval recordings          | would load employer pages during a session | structure recorder (`pnpm eval:record`) runs against pages you open |
| Billing / paid tier (Mar–May)      | Stripe account, tax identity               | code behind a flag, account steps will be added here when reached   |
| Custom domain for the landing page | domain registration                        | GitHub Pages default URL                                            |

## Agent prompts that still need a click (bypass permissions on)

None observed in this session. If one appears it will be listed here with the command.
