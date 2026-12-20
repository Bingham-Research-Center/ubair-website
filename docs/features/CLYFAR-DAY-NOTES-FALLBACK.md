# Clyfar Day Notes: Fallback Rule

**Decision (John, 18 Dec 2026): Ffion picks the days.** Up to three cells of the Clyfar page's
all-runs grid (a day and a level), or none, chosen by the model with no rule, each with a note of
25 words at most. The upload contract (manifest 2.14.0; `DAY_NOTES` in
`public/js/llmForecast.js`) holds what is picked to its format and to Clyfar's wording; it does
not judge the choice.

**Why.** The inputs are small (31 runs of four levels over 17 days, Clyfar's scenarios, a GEFS
digest), so the model can read them whole, and picking the days that matter is interpretation.
Compute goes where interpretation must be nimble: **Fable 5.2 at xhigh for the long Ffion
outlook only; Opus at xhigh for the shorter texts**, among them the tabs run that carries the
notes.

**Fallback.** If the notes read wrong too often ("When to switch"), move to the rule John
rejected (option 2) or to the hybrid (option 3), and write guardrails. This page keeps them ready.

## Option 2 (rejected): a rule picks, Ffion writes

- **Where it would live:** `brc-ffion`. `ffion/digest.py` computes the candidate cells from the
  run's 31 possibility files, the prompt lists them, and `ffion/checks.py` refuses a note whose
  day and level is not a candidate. **The website needs no change:** the contract already
  carries `date`, `level` and `note`.
- **The rule proposed (A):** a day is a candidate at `elevated` or `extreme` when at least 3 of
  the 31 runs find that level possible (a possibility above 0). Rank by level, then by the
  number of runs, then by date, and keep 3. The model writes one note per kept cell and may not
  add or drop one.
- **For it:** the same data always marks the same days; a reader can learn what a frame means;
  it can be tested; no frame sits on a cell no run supports; shorter prompts.
- **Against it:** a fixed threshold misses the story (the first day of a build, the clear-out, a
  week of moderate under a strengthening inversion). It marks by count, not by weight. Its
  thresholds need John to set and tune them. Marks come and go as a count crosses 3.

**Option 3 (hybrid, not chosen):** the rule gives the candidates and the model chooses up to
three of them, or none, saying why. It is the first step back if option 1 goes astray.

## How often a rule would mark

All 561 complete runs on basinwx.com, 2 Jan 2025 to 17 Dec 2026, read on 18 Dec 2026. A run's
first day is left out (it is usually past when the page shows the run). A cell is a day and a
level.

| Rule | Runs with a mark | Cells when marked (median, max) | Runs over the cap of 3 |
|---|---|---|---|
| **A: ≥3 runs find elevated or extreme possible** (proposed) | 39% | 2, 10 | 12% |
| B: ≥1 run finds elevated or extreme possible | 74% | 4, 14 | 45% |
| C: ≥5 runs find elevated or extreme possible | 19% | 2, 9 | 5% |
| D: mean possibility of elevated or extreme ≥ 0.05 | 26% | 2, 9 | 7% |
| E: ≥8 runs find moderate possible | 26% | 4, 13 | 13% |

Rule A by month (runs marked / runs): Dec 2025 75/103, Jan 2026 22/115, Feb 2026 31/112,
Mar 2026 1/116, Nov 2026 27/41, Dec 2026 61/68. Its marks bunch in early winter.

**Worked example,** the 18Z run of 17 Dec 2026: elevated is possible in 6 runs on 23 and 24 Dec
and in 5 on 25 Dec, so rule A marks those three cells. Moderate in 9 runs on the 23rd is not a
candidate under A; it is under E.

## When to switch: what "weird" looks like

Read the notes beside the grid for a few weeks. Switch, or add a guardrail first, when:

- a frame sits on a cell no run finds possible, or on a background-only day with no reason given;
- a note's numbers (runs, ppb, dates) disagree with the digest;
- marks jump between consecutive runs while the grid barely moves;
- far days (past the coarser-grid line) are marked while nearer days carry more signal;
- quiet grids get three marks, or busy ones none;
- the wording overstates: certainty where the runs disagree. (Talk of a chance is already
  refused at upload.)

**Guardrails short of switching,** cheapest first: give the model each day's run counts and mean
possibilities in the digest (it should have them anyway); have `ffion/checks.py` refuse a frame
on a cell with no run above zero; then option 3.

## Comparing without switching

Have `brc-ffion` log, each run, the model's cells beside rule A's candidates (its usage log
already records each call). Their agreement over a season says how much the rule would change;
the disagreements are what John reads.

## Code map

| What | Where |
|---|---|
| The contract and its checks | `DAY_NOTES`, `dayNoteErrors`, `placementDayNotes` in `public/js/llmForecast.js`; `DATA_MANIFEST.json` 2.14.0 |
| Drawing the notes | `public/js/clyfarNotes.js`; `docs/features/CLYFAR-FORECAST-PAGE.md` |
| The producer's side | ask P42 in `docs/NWP-PRODUCER-HANDOFF-nov20.md` |
| The counts above | a one-off read of the stored `forecast_possibility_heatmap_*` files on basinwx.com |
