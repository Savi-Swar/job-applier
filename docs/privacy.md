# Job Applier privacy policy

Effective 2026-12-02. Applies to the Job Applier Chrome extension published by Savitur Swarup.

## The short version

Everything you put into Job Applier stays in your browser. The only things that leave your
device are (1) the application you choose to submit, sent to the employer's site when you
click Submit, (2) the text of your profile and the job posting, sent to the AI provider you
configured when you ask for a drafted answer, and (3) optional telemetry that is off by
default and contains only counts.

## What is stored, and where

All of the following live in `chrome.storage.local` on your computer and sync nowhere:

- Your profile: name, contact details, address, links, education, work history, work
  authorization answers, screener answers, optional demographic choices, highlights.
- Resumes you upload, as files inside extension storage.
- Your application tracker, postings cache, answer memory (previous AI drafts), gap log
  (which fields on which sites were left unfilled), and a cost ledger (token counts,
  estimated cost of AI calls, the job-board family, and a random per-page task id so the
  popup can show cost per application).
- If you connect Gmail: an OAuth token with the read-only scope.

Uninstalling the extension deletes all of it. "Backup" writes a JSON copy to your Downloads
folder only when you ask, plus a weekly silent backup you can turn off.

## What leaves your device

1. **To the employer's site.** Values the extension fills are in the page like anything you
   typed. They are sent to the employer only when the form is submitted. The extension
   submits only after you click Submit on its review screen; it never submits on its own.
   Some job boards upload a resume to their servers as soon as it is attached, before
   submission. The review screen tells you when a resume was attached.
2. **To the AI provider you configured.** When a free-text question is drafted, the
   extension sends your profile (as saved in Options), the text of the current job posting,
   the question, and up to two of your previous answers to similar questions, to the model
   provider whose API key you entered (Google Gemini by default). That provider's privacy
   terms apply to that request. No AI call is made for ordinary fields; only for drafting.
3. **To job boards' public APIs.** The feed reads public postings from GitHub internship
   lists, Greenhouse and Lever public board APIs, and LinkedIn's public guest search. These
   requests carry no profile data.
4. **To Google (optional).** If you connect Gmail, the extension reads messages from the
   last 21 days with the read-only scope to detect interview, assessment and rejection emails
   and update your tracker. Message bodies are processed in memory and not stored.
5. **Telemetry (optional, off by default).** See below.
6. **Nowhere, for the "Share this week" summary.** The popup builds a text summary and an
   image card from your local tracker and AI ledger. The text names counts and job-board
   families; employer names are added only if you tick the box. The image never carries
   employer names. Copying or saving is yours to do; the extension posts nothing anywhere.

## Telemetry

Off until you turn it on in Options. When on, the extension records events with these fields
only: event type, job board name (one of 15 known boards or "other"), counts (fields filled,
AI drafts, fields skipped, applications in a shared summary), durations, model name and token
counts, cost in micro-dollars, whether a share was text or an image, extension version, and
a random install id. There is no free text: no names, emails, URLs,
employer names, job titles, answers or page content. The schema is enforced in code
(`src/telemetry/events.ts`) and tested.

There is currently no telemetry server. Events accumulate locally (at most 2,000) and you
can export or delete them from Options → Anonymous usage statistics. Turning the setting off
deletes the events and the install id. When an endpoint is added, this policy will name it and the
extension will ask again before sending anything.

## What the extension never does

- Submit an application, send a message, create an account or make a payment without your
  explicit click on a confirmation. This is enforced in code with tests.
- Fill demographic questions with anything but your stored choice or "decline".
- Tick consent, certification or "I agree" boxes.
- Fill hidden honeypot fields, or Social Security, passport, driver's license, date of
  birth or criminal history fields.
- Automate LinkedIn Easy Apply.
- Sell or share your data with anyone.

## Your choices

- Export everything: Options → Your data → Export everything (JSON). The file includes your
  API key and resumes; keep it private.
- Delete everything: Options → Your data → Delete everything. This clears all local storage,
  revokes the Gmail grant at Google if one exists, and cannot be undone. Uninstalling the
  extension also removes its storage.
- Turn off AI drafting: untick "Draft free-text answers with AI" in the popup.
- Turn off telemetry: Options → Anonymous usage statistics.
- Disconnect Gmail: Options → Your data → Disconnect Gmail (revokes the grant at Google and
  forgets the tokens here). You can also revoke it at myaccount.google.com/permissions.

## Contact

Open an issue at https://github.com/Savi-Swar/job-applier/issues or email the address on the
GitHub profile.

## Changes

2026-12-02: first version.
2026-12-03: cost ledger fields described; telemetry export/delete controls named.
2026-12-03: "Share this week" summary described (local only); share event fields listed.
2026-12-03: "Your data" controls named (export, delete everything, disconnect Gmail).
