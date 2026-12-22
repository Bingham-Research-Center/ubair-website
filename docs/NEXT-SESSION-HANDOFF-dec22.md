# Next Session Handoff — Dec 22

Where things stood at 17:20Z on 22 Dec 2026. Nothing has shipped since v2.5.7: basinwx.com runs
v2.5.7, `.dev` runs 2.5.8-dev, and `dev` has only docs on top. This is for John and the next
agent on either website box (the ops box reads it with
`git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec22.md`); CHPC sessions start from
`NWP-PRODUCER-HANDOFF-nov20.md` §0. Check each line against `scripts/probe.py` and
`gh pr list` first. Rules that last are in `CLAUDE.md`. The next `*-HANDOFF-*.md` replaces this
file; 21 Dec (the v2.5.7 release, both deploys, the 23Z diagnosis) is in
`git show 26954a7:docs/NEXT-SESSION-HANDOFF-dec21.md`.

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops`, `main` | 2.5.7, tag `v2.5.7` | `30c51b4`, `3ada594` |
| www.basinwx.com | 2.5.7, manifest 2.17.0, `release matches newest tag v2.5.7` | `30c51b4`, started 22:28:51Z on 21 Dec |
| `dev` | 2.5.8-dev: #645 (handoff), #646 (23Z docs), #648 (this handoff, `CLAUDE.md`) | `26954a7` before #648 |
| www.basinwx.dev | 2.5.8-dev, manifest 2.17.0 | `ab5f932`, started 22:41:33Z on 21 Dec |

`.dev` lags `dev` by docs only: no deploy is needed for them.

**Health, 17:05Z on 22 Dec:** `probe.py` ok on both boxes. Every scheduled product fresh; the
feed's 17 variables all in the manifest; one refused upload on record (the probe's own, 18 Dec).
Prod's one WARN is as before: `clyfar_background_experiment no_data` (§3). LLM outlooks are
landing again (`llm_outlooks` 25 min old); brc-data-ops #32's longer limit is live.

**22 Dec, on John's OKs (dialog):** #646 merged (squash `26954a7`). His RRFS calls for #647:
the run picker as built, and **the 00/06/12/18Z runs to hour 84 as well** as the 3-hourly runs to
hour 18. He asked to see Ffion's day notes: they were drawn on the `.dev` page in headless
Chromium (§2) and the screenshots sent to him.

## 2. Open PRs

| PR | State | Waits on |
|---|---|---|
| ubair-website #647 | draft, CI green | the 84 h work (§4, dev box 1), then John's merge OK, then a `.dev` deploy |
| ubair-website #648 | ready | John's merge OK (docs only) |
| brc-data-ops #34 (O37) | open, CHPC's | John's merge: moves the Ffion job to brc-ffion `4d2d7ad` at xhigh, so day notes go to **both** hosts. Its merge is also the `.com` decision for P42 |

**The day notes, as drawn (22 Dec):** CHPC's test file `llm_forecast_ffion_20261221_2300Z.json`
(21 Dec 12Z run) had been replaced by scheduled runs, so the dev box routed it, with that run's
Clyfar answer built from the files on disk and the clock at 00:30Z on 22 Dec, over the live
`.dev` page. Three cells framed and numbered, the three notes listed under the grid, at 390 and
1366 px; no failed request, console error or sideways scroll. Nothing on the box changed.

## 3. What needs John

- **brc-data-ops #34:** merge, or say what the notes need first.
- **#647:** the merge, once the 84 h part is built.
- **The one-box flag:** prod's probe warns `clyfar_background_experiment no_data`, and
  `rrfs_surface_layers` will do the same. A manifest field naming a product's boxes would stop
  both. Worth it?
- **#168:** prod's prune `--apply` (root, ops box), then whether a daily cron runs it per box.
- **The three missing LLM outlooks** (19 Dec 12Z, 18Z; 20 Dec 00Z): make them or not; and O36's
  two clyfar changes (the Data Logger's 340 paths; `LLM-GENERATE.sh` sets no effort or tools).
- **HRRR's 23Z run:** nothing unless he wants one of two changes (skip re-sending a run already
  sent; a :15 slot after each long run). Explained in producer handoff §0.
- **#480** (four camera thresholds), **#489** (does `CONFIDENCE_TAXONOMY.md`'s display plan
  stand?), **#574** (hold the gzipped road answer?). clyfar #29 (draft): superseded?
- Carried: the Open-Meteo question of 14 Dec, #538, #552 part 3, dark mode (#355), the 12 Nov
  test outlook on `.com` (kept).

## 4. Microtasks, by where they run

**Dev box** (`/srv/ubair-website` as `deploy`; worktrees in `~/worktrees`)
1. **#647, the 84 h runs** (worktree `~/worktrees/rrfs-map`): manifest `forecast_hours`
   maximum 18 → 84, the slider and its labels across days, the changelog. **Size first:** the
   18 h file is 2.7 MB, so 85 hours is about 12 MB, over the upload's 10 MB limit (multer). Every
   3 h past hour 18 is 41 hours, about 6 MB. Test with a made-up 84 h file at 390 and 1366 px.
2. In #647 too: the `CLAUDE.md` RRFS line (one model at a time, named, Forecasters only, `.dev`
   only), P43's hours, and HRRR's stale source sentence ("usually 3 to 6 hours old"; about 2 h
   since 5 Dec) in `forecast_weather.js`. Mark ready; Copilot after five minutes.
3. After #647 merges: deploy `.dev` (John's OK), then check the first real RRFS file in a browser.
4. If John says yes to the one-box flag: manifest field, `probe.py`, the freshness monitor, a test.
5. After #648 merges: remove `~/worktrees/close-out`; ask John before deleting the branches
   `docs/close-out-dec22` and `docs/hrrr-23z-explained` (merged).
6. After #34 is live: the first scheduled file with notes, on both boxes, in a browser.

**Ops box** (root, John)
1. Nothing to deploy. #168's `--apply` on his OK (`.dev`'s run on 20 Dec: 127,462 files, 5.3 GB,
   no restart).

**CHPC** (notchpeak1, `~/gits/brc-data-ops`)
1. After John merges #34: `git -C ~/gits/brc-data-ops pull --ff-only` (never at :45 to :59); at
   the next slot, `ffion=4d2d7ad…`, `day_notes=N` and both `Verified` lines in the log.
2. After #647 is on `.dev`: P43, `run_rrfs_surface_push.sh` with John's hours (3-hourly to 18 h;
   00/06/12/18Z to 84 h, thinned to fit 10 MB as #647 settles), `.dev` only.
3. On John's word only: the three missing outlooks
   (`LLM_TIMEOUT=1500 scripts/run_llm_stage.sh <init>`); O36's clyfar changes; clyfar #29.

**ADS-B hub:** nothing open; `aircraft` fresh on both boxes.

## 5. Ready to paste

**CHPC:**

> From the website, 22 Dec. Context: `git -C ~/gits/ubair-website fetch -q && git -C ~/gits/ubair-website show origin/dev:docs/NWP-PRODUCER-HANDOFF-nov20.md` (§0: P42, "Missed Clyfar cycles", "HRRR's 23Z run").
> 1. **#34:** I have screenshots of the 21 Dec 23Z notes drawn on `.dev`. Pull only once I merge it.
> 2. **HRRR's 23Z run:** nothing to do; NOAA posts it late.
> 3. **RRFS (P43):** I chose the picker and the 84 h runs too; wait for website #647 and `.dev`.
> 4. Outlooks, clyfar changes, clyfar #29: only on my word.

**Ops box:**

> Prod runs v2.5.7 (`30c51b4`); nothing to deploy. Context: `git fetch && git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec22.md`. #168's `--apply` only on my OK.
