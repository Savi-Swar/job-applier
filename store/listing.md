# Chrome Web Store listing (ready to paste)

Everything the Developer Dashboard asks for, in the order it asks. Nothing here has been
submitted; Savi uploads `store/dist/job-applier-<version>.zip` and pastes these fields.

## Store listing

**Name:** Job Applier

**Summary (132 chars max):**
Fills job applications from your profile, drafts answers with AI, and submits only after you review and confirm.

**Category:** Productivity → Workflow & Planning

**Language:** English (United States)

**Detailed description:**

Job Applier fills job application forms from a profile you write once, drafts the free-text
questions with AI, attaches the right resume, and then shows you every value it is about to
send. Nothing is submitted until you click Submit on that review screen. If you close it,
nothing leaves your browser and one click undoes every fill.

What it does
• Autofills Greenhouse, Lever, Ashby, Workday, iCIMS, SmartRecruiters, Workable, Jobvite,
BambooHR, Dover, Rippling, Oracle, SuccessFactors, Taleo and Eightfold application forms.
On any other site, click the toolbar button to fill the current page.
• Drafts answers to "Why do you want to work here?" style questions from your own profile and
the job posting. Drafts are highlighted in orange so you read them before anything is sent.
• Review before submit: a panel lists every field, its value and where it came from. Submit is
a single explicit click. The extension never submits on its own.
• A tracker and dashboard: fresh postings from public internship lists and company boards,
a morning briefing, application funnel stats, follow-up reminders, calendar view.
• Everything (profile, resumes, tracker) is stored in your browser only.

What it never does
• Submit, send, or pay without your click. Irreversible actions are gated by a confirm step
that the code cannot bypass; the open-source test suite proves it.
• Fill demographic (EEO) questions with anything other than your stored choice or
"decline to self-identify". Tick consent or certification boxes. Type into hidden
honeypot fields. Autofill LinkedIn Easy Apply.
• Collect your data. Telemetry is off by default and, when on, contains only counts and
board names (see the privacy policy).

Open source, MIT licensed: https://github.com/Savi-Swar/job-applier
Published eval: 23 reconstructed application flows across 11 job boards, 100% task success,
0 unconfirmed submissions (see the README for method and limits).

**Screenshots (1280x800):** `store/screenshots/1-filled-form.png`,
`2-review-before-submit.png`, `3-popup.png`, `4-options.png`

**Small promo tile (440x280):** `store/screenshots/promo-440x280.png`

**Official URL:** https://github.com/Savi-Swar/job-applier
**Homepage URL:** https://savi-swar.github.io/job-applier/
**Support URL:** https://github.com/Savi-Swar/job-applier/issues

## Privacy practices

**Single purpose description:**
Fill job application forms from the user's saved profile, draft answers with an AI model the
user configures, and track applications. All features serve completing job applications.

**Permission justifications:**

| Permission                                    | Justification                                                                                                                                                                                                                              |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `storage`, `unlimitedStorage`                 | Profile, resumes (as data URLs), tracker and postings cache are kept in `chrome.storage.local`. Resumes make this exceed the default quota.                                                                                                |
| `activeTab`, `scripting`                      | "Fill this page" injects the autofill content script into the current tab when the user clicks the toolbar button, on sites not in the content-script list.                                                                                |
| `alarms`                                      | Daily 8am "fresh postings" notification and the hourly feed refresh.                                                                                                                                                                       |
| `notifications`                               | The daily briefing notification.                                                                                                                                                                                                           |
| `downloads`                                   | Weekly silent backup of the tracker to `Downloads/job-applier-backups/` and manual export.                                                                                                                                                 |
| `clipboardWrite`                              | "Copy for Sheets" copies the tracker grid.                                                                                                                                                                                                 |
| `identity`                                    | Optional Gmail read-only sign-in (`launchWebAuthFlow`) so the tracker can detect interview and rejection emails. Only when the user clicks Connect Gmail.                                                                                  |
| Host: ATS domains (Greenhouse, Lever, …)      | Autofill content script runs on application pages of these boards.                                                                                                                                                                         |
| Host: `https://*/*`                           | Fetching job descriptions from arbitrary posting URLs for the "Analyze posting" feature and reading public company board APIs (Greenhouse, Lever, GitHub lists, LinkedIn guest search). No content script is injected via this permission. |
| Host: `googleapis.com`, `accounts.google.com` | Gmail API (read-only scope) and OAuth.                                                                                                                                                                                                     |
| Host: `http://127.0.0.1/*`                    | Optional local developer bridge, off by default.                                                                                                                                                                                           |

**Remote code:** No. All code ships in the package; the LLM is called over HTTPS with JSON and
returns text only.

**Data usage disclosures (tick):**

- Personally identifiable information: **Yes** (name, email, phone, address, education, work
  history, resume), stored locally and sent only to the job site the user is applying to and
  to the AI provider the user configured, for drafting answers.
- Authentication information: **Yes** if the user connects Gmail (OAuth token, stored locally).
- Personal communications: **Yes** if the user connects Gmail (read-only, processed locally to
  update the tracker; email bodies are not stored).
- Website content: **Yes** (the application form fields and job posting text on the current
  page, to fill the form and to prompt the AI).
- Not collected: health, financial, location, web history, user activity.

**Certifications (tick all three):**

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes unrelated to the item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://savi-swar.github.io/job-applier/privacy.html
(source: `docs/privacy.md`; enable GitHub Pages from the `docs/` folder on `master`).

## Before clicking Publish (Savi, manually)

1. Revoke the Gemini key that was committed in the first commit of this repo (AI Studio →
   API keys). It is blank in HEAD but lives in git history.
2. Pay the one-time $5 developer registration and complete identity verification.
3. Enable GitHub Pages (Settings → Pages → Deploy from branch `master`, folder `/docs`) so the
   privacy policy URL resolves.
4. `pnpm store:pack` and upload `store/dist/job-applier-2.1.0.zip`.
5. Paste the fields above. Upload the four screenshots and the promo tile.
6. Visibility: Unlisted for the first 10 users, then Public.
