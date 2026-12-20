# Ozone Outlook Email

**What it is.** An Official Outlook is emailed to a list: the same words as the page, in the
site's colours, with the same risk pills and links, the logo inside the message, and a plain-text
copy for mail programs that want one. An Interim Update is never emailed.

**Who sends it (JRL, 15 Dec 2026): the forecaster, from CHPC**, with `bin/issue-outlook` in
`brc-data-ops` (run book: its `docs/SOP-OZONE-OUTLOOK.md`). That tool takes the email's rendering
from this repo (`scripts/outlook-email.mjs --render`) and sends it once the forecaster says so.

**The mailer in this repo is switched off on both boxes and stays off.** It is built and tested,
but the upload route does not call it, so it cannot send by itself. With it on as well, the list
would get two copies. The sections down to "Setting it up on a box" describe what it would do.

## What happens when an outlook is published

1. The upload route accepts the outlook and tells the mailer.
2. The mailer notes it in a ledger and **holds it for 10 minutes**. An email cannot be
   recalled, so this is the window for catching a mistake.
3. When the hold runs out the mailer reads the file again and sends it, unless by then it has
   been deleted, a newer outlook has landed, it is more than a day old, it no longer passes
   the outlook check, or its title makes it an Interim Update. The ledger records which.
4. Everyone on the list gets one message. Recipients are in BCC, so nobody sees anybody else's
   address; the visible recipient is the sending address.

## Fixing a mistake

- **Wrong words, noticed within 10 minutes:** fix the file and push the same name again. The
  hold is not restarted and the corrected text is what goes out.
- **Wrong issue time in the name:** push the outlook again under the right name before the
  first one's hold ends. Whichever of the two carries the later time is the one sent, and the
  other is skipped as overtaken. So if the wrong name is the later one, delete it from the box
  first.
- **Should not have gone at all:** delete the file from the box inside the hold.
- **Already sent:** it cannot be unsent. Push a corrected outlook under a new time, or resend
  by hand (below).

## Promises it keeps

- **Off unless switched on, per box.** Each box has its own switch and its own list. Both
  boxes receive every outlook, so two boxes with the same list would mail it twice: `.dev`
  mails the test list, and later `.com` mails the real one.
- **Switching it on never mails the backlog.** Only an outlook published while the switch is
  on is ever held for sending.
- **At most once.** "Sending" is written to the ledger before the mail server is contacted and
  is never retried automatically. If the app dies mid-send, the list gets the email once or
  not at all, never twice. A send that was started and not confirmed shows as such in the
  status, for a person to check.
- **A preview never sends,** though it carries a copy of the box's settings.
- **No addresses in logs.** The ledger, the app's log lines and the status route hold counts
  of recipients, never addresses, and never the mail password.
- **The colours are the site's.** Every colour in the message is read from
  `public/css/theme/tokens.css` when the message is built. A retheme reaches the email with no
  change here, and a missing colour stops the send rather than sending a broken message.

## Setting it up on a box

Settings go in that box's `.env` (names and notes are in `.env.example`):

| Setting | What it is |
|---|---|
| `OUTLOOK_EMAIL_ENABLED` | `true` to send. Anything else is off |
| `OUTLOOK_EMAIL_SMTP_HOST`, `_SMTP_PORT`, `_SMTP_USER`, `_SMTP_PASS` | The mail login. Port 587, or 465 for TLS |
| `OUTLOOK_EMAIL_FROM` | Who it is from: the login or an alias it may send as |
| `OUTLOOK_EMAIL_TO` | The list, comma-separated. One list address is better than many people |
| `OUTLOOK_EMAIL_SITE_URL` | This box's own address, for the links |
| `OUTLOOK_EMAIL_HOLD_MINUTES` | The hold. 10 if unset |
| `OUTLOOK_EMAIL_REPLY_TO`, `_SUBJECT_PREFIX`, `_STATE_DIR` | Optional |

They are read when the app starts, so a change needs a restart.

Then, from the repo root on that box:

```bash
node scripts/outlook-email.mjs --status                       # is it on, and what is missing
node scripts/outlook-email.mjs --verify                       # log in to the mail server; sends nothing
node scripts/outlook-email.mjs --render <outlook.md> --out ~/email-preview    # write the email to look at
node scripts/outlook-email.mjs --send <outlook.md> --to you@example.org       # one test, to one address
node scripts/outlook-email.mjs --resend outlook_YYYYMMDD_HHMM.md --confirm    # the whole list, again, now
```

`--send` reads neither the list nor the ledger and works with the switch off. `--render`
refuses to write inside a live checkout. `GET /api/monitoring/outlook-email` (with the API key)
shows the same as `--status` from outside the box.

**Trying it safely the first time:** set the list to yourself alone, a 2-minute hold and
`OUTLOOK_EMAIL_SUBJECT_PREFIX=[TEST]`; restart; wait three minutes and confirm nothing
arrived; then push one labelled test outlook to that box only and expect exactly one email.

## What it costs the box

Measured on the dev box (2 GB, one CPU), 1 Dec 2026:

- **Idle:** one timer a minute that reads a ledger of a few lines. Nothing else runs unless an
  outlook is held.
- **A send:** building the message takes about 70 ms the first time and 4 ms after, and loads
  the markdown library on first use, about 11 MB of memory that stays for the life of the app.
  The message is about 8 KB of HTML and 3 KB of text.
- **Disk:** `markdown-it` and its four small dependencies, about 1.6 MB in `node_modules`,
  fetched by the `npm install` that every deploy already runs. The ledger grows by three short
  lines per outlook.
- **Network:** one SMTP conversation per outlook. The logo at the foot of an outlook goes inside
  the message (10 KB), because many mail programs do not fetch a remote picture until asked.

## For developers

- `server/outlookEmailRender.js`: `renderOutlookEmail({ filename, markdown, siteUrl })` →
  `{ kind, subject, html, text, images }`. `images` are the PNGs beside the outlooks that `html`
  shows as `cid:`; attach them inline. It runs at CHPC from ten files and markdown-it alone
  (`outlookEmailRender.test.js` lists them): a new import there breaks the email. markdown-it 14.3.4, pinned to the version the pages load
  (`outlookEmailRender.test.js` fails if they part), raw HTML off, inline styles only.
- `server/themeTokens.js`: reads `tokens.css` and resolves a token to its value. No script
  holds a hex; a test scans the files behind the email to keep it so.
- `public/js/outlook-highlight.js`: the risk and confidence marking, one module for the two
  pages and the email.
- `server/outlookMailer.js`: settings, the ledger (`logs/outlook-email/ledger.jsonl`, the only
  state), the hold and the sweep, `notePublished`, `sendNow`, `status`.
- `scripts/outlook-email.mjs`: the hand tools above. `--render` also writes `<name>.json`, the
  whole message, which is what `brc-data-ops` sends.
- Started with the other background jobs (`server/startup/backgroundJobs.js`), stopped at
  shutdown, never started under `PREVIEW_MODE`.
- The subject is fixed words built from the outlook's own risk lines: the risk for days 1–5,
  then any later window whose risk is higher. With no risk line it stops at the date.

## Not done

- The upload hook, on purpose: the email is sent from CHPC.
- `.com` is not configured, and outbound SMTP from the prod box is untested.
- There is no unsubscribe link: a list address run by a list service brings its own, and is
  the better home for a public list than names in `.env`.
