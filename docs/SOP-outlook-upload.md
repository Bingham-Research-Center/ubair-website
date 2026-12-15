# SOP: issuing an ozone outlook

One route: write a draft from the template, check it, and push it through the upload route to
both sites. Each site checks it again, refuses it with the reasons if anything is wrong, and
lists it at once.

**Operators:** the run book for issuing an outlook is in `brc-data-ops`
(`docs/SOP-OZONE-OUTLOOK.md`), with one command that drafts, opens the editor, checks and
pushes. This page is the contract that command keeps: the template, the check and the upload.

## Two kinds

The title line says which kind an outlook is, and `outlookKind()` in
`public/js/outlookTemplate.js` reads it:

| Title | Kind | On the pages and the homepage tile | Emailed |
|---|---|---|---|
| `## Uintah Basin Winter Ozone: **Official Outlook**` | `official` | yes, as the current outlook | yes, by the forecaster, from CHPC (`features/OZONE-OUTLOOK-EMAIL.md`) |
| `## Uintah Basin Winter Ozone: **Interim Update**` | `interim` | yes, as the current outlook | **never** |

Both meet the same template and the same check. Draft an interim update with `--interim`.
Only the title is read: a sentence that mentions an interim update changes nothing, and older
outlooks with another title count as `official`.

## Quick reference

```bash
# Anywhere with this repo and node (a laptop, CHPC):
node scripts/new-outlook.cjs --out ~/outlooks            # draft stamped now, in Mountain time
node scripts/new-outlook.cjs 20260306 1300 --out ~/outlooks   # or for a stated Mountain time
node scripts/new-outlook.cjs --interim --out ~/outlooks        # an Interim Update (website only)
$EDITOR ~/outlooks/draft_20260306_1300.md                # fill in every [PLACEHOLDER]
node scripts/new-outlook.cjs --validate ~/outlooks/draft_20260306_1300.md
node scripts/new-outlook.cjs --publish  ~/outlooks/draft_20260306_1300.md
#   -> ~/outlooks/outlook_20260306_1300.md, and the push command

# On CHPC (brc-tools, with DATA_UPLOAD_API_KEY and BASINWX_API_URLS set):
python -m brc_tools.download.push_outlook ~/outlooks/outlook_20260306_1300.md
```

## Steps

### 1. Draft

`node scripts/new-outlook.cjs [YYYYMMDD] [HHMM] [--out DIR]` writes `draft_YYYYMMDD_HHMM.md`
with the three windows dated and the `Issued:` line written. The stamp is the issue time **on
the Mountain wall clock**, whatever clock the machine keeps; with no date it is now. The draft
goes to the current directory unless `--out` names another. The script refuses the directory
the site serves, where a draft would be public.

### 2. Write

Replace every `[PLACEHOLDER]`. Under each `### Day a–b` heading, directly beneath it:

**Risk line**, one of (capitals, on a line of its own):
- `NO RISK OF ELEVATED OZONE`
- `LOW RISK OF ELEVATED OZONE`
- `SOME RISK OF ELEVATED OZONE`
- `MODERATE RISK OF ELEVATED OZONE`
- `HIGH RISK OF ELEVATED OZONE`

**Confidence line**, one of (capitals, on a line of its own):
- `HIGH CONFIDENCE`
- `MEDIUM CONFIDENCE` or `MODERATE CONFIDENCE`
- `LOW CONFIDENCE`

The pages colour these lines, and the homepage's ozone tile reads the risk lines for days 1–5
and 6–10: green for NO or LOW, amber for SOME or MODERATE, red for HIGH. A sentence in the
discussion may mention the risk or the confidence freely; only a line that says nothing else
is read as a label. Write Markdown only: raw HTML is refused, and the pages would show a tag
as its own text. A `<` that means "less than" needs a space after it (`< 50 ppb`). Leave the
`Issued:` line as the script wrote it: it must say the same minute as the filename.

### 3. Check

`node scripts/new-outlook.cjs --validate <file>` lists every problem and exits 1 if there is
one. The file must be named `draft_YYYYMMDD_HHMM.md` or `outlook_YYYYMMDD_HHMM.md`: any other
name fails here, as it would at upload. The rules are `validateOutlook()` in
`public/js/outlookTemplate.js`, the same function the upload route runs:

- an `Issued: … Mountain Time, …` line that agrees with the filename
- the three headings `### Day 1–5`, `### Day 6–10`, `### Day 11–15`, once each
- under each, exactly one risk line and one confidence line, as listed above
- no `[PLACEHOLDER]` left, no raw HTML, no code fence, a real date and time not more than a day ahead

A missing `Forecasters:` line is a warning only.

### 4. Name it and push

`node scripts/new-outlook.cjs --publish <draft>` checks the draft again, renames it
`outlook_YYYYMMDD_HHMM.md` beside itself, and prints the push command. **It does not make
anything live.** The outlook goes live when brc-tools posts it:

```bash
python -m brc_tools.download.push_outlook /path/to/outlook_YYYYMMDD_HHMM.md
```

That posts to every URL in `BASINWX_API_URLS` (`www.basinwx.com` first, `www.basinwx.dev` as
the mirror). Uploads are accepted from CHPC hosts only (`UPLOAD_ALLOWED_HOSTS` in each site's
`.env`), so push from CHPC; copy the file there first if it was written elsewhere.

### 5. Confirm

The outlook is on `/forecast_outlooks` and the homepage as soon as the push returns. A refused
push prints the site's answer: a 400 with an `errors` list in the same words as step 3.

## Corrections

- **A mistake in the text:** edit the file and push the same name again. It replaces the
  outlook whole.
- **A wrong issue time:** it is part of the name. Write a new draft with the right stamp and
  push that; ask for the wrong file to be deleted on each box (`public/api/static/outlooks/`),
  after which the list corrects itself within five minutes.
- **Never rename or edit a file in the served directory by hand** to publish: it reaches one
  box only and leaves no upload record.

## Troubleshooting

- **400 "The file does not match the outlook template":** read the `errors` list; run step 3.
- **400 with "The filename must be outlook_YYYYMMDD_HHMM.md":** a draft or a mis-typed name was
  pushed. Use `--publish` to name it.
- **403:** the push did not come from an allowed host. Push from CHPC.
- **Accepted by one site and refused by the other:** the two are on different versions. Until
  `www.basinwx.com` runs website 2.0.0 only `www.basinwx.dev` checks the template, so always
  run step 3 first.
- **Colours missing on the page:** the risk or confidence line is not exactly as listed.
