# Next Session Handoff — Dec 22

Where things stood at 18:00Z on 22 Dec 2026. basinwx.com runs v2.5.7; `.dev` runs 2.5.8-dev
with RRFS in the weather map (#647), waiting for CHPC's first file. This is for John and the next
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
| `dev` | 2.5.8-dev, manifest 2.18.0: #646, #648, #647 (RRFS), this handoff | `8097e3d` before this handoff |
| www.basinwx.dev | 2.5.8-dev, manifest 2.18.0 | `8097e3d`, started 17:54:14Z on 22 Dec (John's OK) |

**22 Dec, each on John's OK:** #646 (squash `26954a7`), #648 (squash `38458e5`) and #647
(merge `8097e3d`) merged, with audit comments; the merged branches `docs/hrrr-23z-explained` and
`docs/close-out-dec22` deleted; `.dev` deployed.

**`.dev`'s deploy, 17:54Z:** `merge --ff-only` `ab5f932` → `8097e3d`, `npm install`, the clean
restart; each exited 0. pm2 alone on 3001, no Claude variable by name. `probe.py` (keyed): ok,
`8097e3d`, manifest 2.18.0; `map_obs` accepted at 17:55:26Z, after the restart. One new WARN,
expected: `rrfs_surface_layers no_data` until CHPC sends a file (§3). Headless Chromium, `/forecast_weather`
in Forecasters, Industry and Public at 390 and 1366 px: no failed request, console error or
sideways scroll; only Forecasters asks for RRFS (one `/api/latest` request); the picker shows
HRRR alone; the source line reads "HRRR sends a run every hour, each about 1¾ hours after it
starts".

**Health, 17:05Z:** `probe.py` ok on both boxes; every scheduled product fresh. Prod's one WARN is
as before: `clyfar_background_experiment no_data`. LLM outlooks land again under brc-data-ops
#32's longer limit.

## 2. What shipped to `.dev` today: RRFS (#647, P43)

- **John's calls:** RRFS in the Forecasters map's run picker, one model at a time, named; its
  3-hourly runs to hour 18 and its 00/06/12/18Z runs to hour 84. A long run reads
  "RRFS Tue 5 AM (12Z), to 84 h" and the slider runs to its last hour. `.dev` only.
- **Sizes** (a made-up 85-hour file from a real HRRR run): 12.2 MB indented, as brc-tools writes
  today, which the 10 MB upload limit refuses; 4.8 MB compact; 0.86 MB gzipped. Hence P43's
  asks (§4, CHPC).
- Checked before the merge with made-up runs at 390 and 1366 px; Jest 2,311 pass in the worktree.

**Ffion's day notes (P42):** CHPC's test file `llm_forecast_ffion_20261221_2300Z.json` was drawn
over the live `.dev` Clyfar page in headless Chromium (that run's answer built from the files on
disk, the clock at 00:30Z on 22 Dec): three cells framed and numbered, the notes listed, no
errors. Screenshots went to John. brc-data-ops #34 is the merge that sends notes to both
hosts. **Since 22:56Z on 22 Dec they are on both:** John merged #34 at 17:46Z, and the 22:55Z slot
sent `llm_forecast_ffion_20261222_2255Z.json` (the 12Z run, three notes), accepted by both boxes.
P42 is in Done (producer handoff §0), with what the ops box read without a browser. **Seen in a
browser at 22:57Z** (dev box, `/forecast_air_quality` on `.dev` and `.com`, 390 and 1366 px): three
cells framed with numbered tabs, the notes listed, no failed request, console error or sideways
scroll; at 390 px the tabs on 5 and 6 Jan are 2.9 px apart on different rows and cover nothing.

## 3. What needs John

- **brc-data-ops #34:** done (merged 17:46Z on 22 Dec; notes on both hosts since 22:56Z).
- **The one-box flag:** `.dev` now warns `rrfs_surface_layers no_data` until CHPC sends, and
  prod warns for both `clyfar_background_experiment` and, once its release carries manifest 2.18.0,
  `rrfs_surface_layers`. A manifest field naming a product's boxes would stop the second kind.
  Worth it?
- **#168:** prod's prune `--apply` (root, ops box), then whether a daily cron runs it per box.
- **The three missing LLM outlooks** (19 Dec 12Z, 18Z; 20 Dec 00Z), and O36's two clyfar
  changes (the Data Logger's 340 paths; `LLM-GENERATE.sh` sets no effort or tools).
- **HRRR's 23Z run:** nothing unless he wants one of two changes (skip re-sending a run already
  sent; a :15 slot after each long run). Producer handoff §0.
- **#480** (four camera thresholds), **#489** (does `CONFIDENCE_TAXONOMY.md`'s display plan
  stand?), **#574** (hold the gzipped road answer?). clyfar #29 (draft): superseded?
- **The next release:** `dev` now carries #647 (RRFS on `.dev` only). A v2.5.8 train would take
  it to prod, where RRFS stays hidden and asks nothing until a file is sent there.
- Carried: the Open-Meteo question of 14 Dec, #538, #552 part 3, dark mode (#355), the 12 Nov
  test outlook on `.com` (kept).

## 4. Microtasks, by where they run

**Dev box** (`/srv/ubair-website` as `deploy`; worktrees in `~/worktrees`)
1. After CHPC's first RRFS files: a short and a long run on `.dev` in a browser at 390 and
   1366 px; then a PR setting the manifest's `frequency` from CHPC's installed lines.
2. If John says yes to the one-box flag: a manifest field, `probe.py` reads it, a changelog entry.
3. Done at 22:57Z on 22 Dec: the 22:55Z file's notes on `/forecast_air_quality`, on both boxes, in
   a browser at 390 and 1366 px (§2; P42's row has the measurements).
4. On John's word: delete the merged branches `feat/rrfs-map-dev` and `docs/handoff-dec22-pm`.

**Ops box** (`/var/www/ubair-website` as root, John)
1. Nothing to deploy. #168's `--apply` on his OK (`.dev`'s run on 20 Dec: 127,462 files,
   5.3 GB, no restart).

**CHPC** (notchpeak1)
1. **brc-data-ops #34:** done. Pulled (`67c726a`), and the 22:55Z slot on 22 Dec sent three notes
   to both hosts.
2. **P43, now that #647 is on `.dev`** (its row in producer handoff §0):
   (a) **brc-tools** (a worktree of `~/gits/brc-tools`, a PR): compact JSON in `_write_json`
   (`brc_tools/nwp/basinwx.py`): an 85-hour run 12.2 → 4.8 MB, HRRR's 2.76 → 1.10 MB;
   (b) **brc-data-ops:** a second line about HH+3:45 UTC for the 00/06/12/18Z runs with
   `--max-fxx 84`, checking `is_published`; (c) measure the memory (about 9 GB if it grows with
   the hours): a Slurm job. Then install both lines, `.dev` only, and report them.
3. On John's word only: the three missing outlooks
   (`LLM_TIMEOUT=1500 scripts/run_llm_stage.sh <init>`); O36's clyfar changes; clyfar #29.

**ADS-B hub:** nothing open; `aircraft` fresh on both boxes.

## 5. Ready to paste

**CHPC:** on notchpeak1, start Claude Code in `~/gits/brc-data-ops`, then paste:

> From the website, 22 Dec. Context: `git -C ~/gits/ubair-website fetch -q && git -C ~/gits/ubair-website show origin/dev:docs/NEXT-SESSION-HANDOFF-dec22.md` (§4, CHPC) and `git -C ~/gits/ubair-website show origin/dev:docs/NWP-PRODUCER-HANDOFF-nov20.md` (§0: P42, P43).
> 1. **RRFS (P43):** website #647 is on `.dev` since 17:54Z on 22 Dec. Go ahead: compact JSON in brc-tools' `_write_json` (a brc-tools PR from a worktree), a second line with `--max-fxx 84` for the 00/06/12/18Z runs, and a memory check (Slurm if needed). Install both lines pinned to `.dev` and report them.
> 2. **#34:** pull only once I merge it, then check the next slot's log.
> 3. **HRRR's 23Z run:** nothing to do; NOAA posts it late.
> 4. Outlooks, clyfar changes, clyfar #29: only on my word.

**Ops box:** as root, start Claude Code in `/var/www/ubair-website`, then paste:

> Prod runs v2.5.7 (`30c51b4`); nothing to deploy. Context: `git fetch && git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec22.md`. #168's `--apply` only on my OK.

**Dev box:** start Claude Code in `/srv/ubair-website` as `deploy`; it reads this file first
(`CLAUDE.md`, Start here).
