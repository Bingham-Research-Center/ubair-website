# Next Session Handoff — Dec 24

Where things stood at 23:00Z on 24 Dec 2026, put together on the dev box from both boxes' notes
of the day; a line only the ops box could see says so. basinwx.com runs v2.5.10 and is held
there to the end of December; `.dev` runs 2.5.10-dev and wants a deploy once this reopen has
merged. This is for John and the next agent on either website box (the ops box reads it with
`git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec24.md`); CHPC sessions start from
`NWP-PRODUCER-HANDOFF-nov20.md` §0 and from §5 here. Check each line against `scripts/probe.py`
and `gh pr list` first. Rules that last are in `CLAUDE.md`. The next `*-HANDOFF-*.md` replaces
this file; 22 Dec to 21:15Z on 24 Dec in full (v2.5.8, v2.5.9, RRFS, the day notes, every
deploy) is in `git show ca6796a:docs/NEXT-SESSION-HANDOFF-dec22.md`.

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.10, tag `v2.5.10` | `f664102` |
| `main` | the same tree | `cce4688` |
| www.basinwx.com | 2.5.10, manifest 2.19.0, `release matches newest tag v2.5.10` | `f664102`, started 22:22:23Z on 24 Dec |
| `dev` | 2.5.11-dev, from the reopen that carries this note (#673) | `ca6796a` (2.5.10, the strip) before it |
| www.basinwx.dev | 2.5.10-dev, manifest 2.19.0 | `a13a411`, started 21:01:22Z on 24 Dec |

- **The hold (John, 24 Dec):** basinwx.com stays on v2.5.10 to the end of December, and only a
  hotfix reaches `ops`. v2.5.10 was his one exception (`CLAUDE.md`, Start here).
- **Open PRs:** #673, this reopen, and nothing else. After it `.dev` is deployed, on its own
  OK; until then `probe.py` warns `2.5.10-dev vs newest tag v2.5.10` there.
- **Health, 22:50Z** (`probe.py` keyed, from the dev box): ok on both boxes, every scheduled
  product fresh, uploads accepted on both to 22:50:33Z. The 12Z Clyfar run of 24 Dec is the
  newest on both, so the page's eight forecasts run from it back to the 18Z run of 22 Dec.

## 2. What shipped on 24 Dec

**v2.5.9** (the ops box; on basinwx.com from 20:05Z): Ffion's outlook PDF is linked on
basinwx.dev alone and the Clyfar page's top pane is one row (#662); the weather map's late-run
fix (#660).

**v2.5.10, John's exception to the hold:** an urgent help to the forecasters who write the
ozone alert outlooks. The dev box built it and ran the train; the ops box deployed it.

- **#668:** every view of the Clyfar page steps back from the newest forecast through the seven
  before it (Earlier and Later, a bar that stays at the top of the window). On an earlier
  forecast Industry and Forecasters get the LLM text written about it. Forecasters get "Change
  from forecast to forecast": Clyfar's shares over 50, 60 and 75 ppb from all eight, by
  calendar day. The view tabs on the weather, Clyfar and aviation pages are shaded boxes on an
  accent rule. Two new routes, no manifest change, nothing asked of CHPC.
- **#669:** the Forecasters tree of runs is a simple tree, four groups at most, each a large
  button that splits in two and joins back. The full drawing is in the Experimental tab, so on
  basinwx.dev alone.
- **John's calls, all of 24 Dec:** nothing of this in the Experimental tab but the full
  drawing; an earlier forecast shows that run's text only (no outlook PDF; Public none); the
  change between forecasts is a grid the site draws; a step puts "Run by run" back on its
  first run, with a line that **a run's number does not carry over between forecasts**; at most
  four scenarios, the background-only runs being one; no preview, review it in use after the
  deploy. They are written into `CLAUDE.md` (Pages, Clyfar) and
  `docs/features/CLYFAR-FORECAST-PAGE.md` ("The last eight forecasts", the tree, the costs).
  `LLM-FORECAST-TEXT.md` has the one exception to "old text disappears".
- **The train, each merge on John's OK by number and with an audit comment:** #668 (squash
  `cc80a16`, 20:54Z), #669 (squash `a13a411`, 21:00Z), the strip #670 (squash `ca6796a`,
  21:57Z), the promotion #671 (merge `f664102`, 21:59Z), tag `v2.5.10` and the release, prod's
  deploy, then #672 (`main` takes `ops`, merge `cce4688`, 22:55Z).
- **`.dev`'s deploy, 21:01Z** (John's OK): `merge --ff-only` `f7c762f` → `a13a411`,
  `npm install`, the clean restart 34 s after the 21:00:47Z `map_obs` upload; each exited 0.
  pm2 alone on 3001, no Claude variable by name. `probe.py` (keyed) ok; `map_obs` accepted at
  21:05:36Z, after the restart.
- **Prod's deploy, 22:22Z** (the ops box; John's OK, "Deploy now" in a dialog): `git pull
  --ff-only origin ops` `b2b3632` → `f664102`, `npm install`, the clean restart; each exited 0.
  The pull began one second after the 22:22:19Z `road-forecast` upload and the app started at
  22:22:23Z, so the new page files sat over the old routes for about two seconds. pm2 alone on
  3000, restart count 0, no Claude variable by name; 151 camera verdicts restored from disk.
  `probe.py` (keyed): ok, `release matches newest tag v2.5.10`; `nbm_airports` accepted at
  22:25:19Z and `map_obs` at 22:25:31Z, after the restart. The error log's one new line is the
  `fireRestrictionsSummaries.json` notice that every start prints.
- **Checked on prod without a browser** (the ops box): `/api/clyfar-forecast/history` and
  `?run=20261223_1800Z` answer 200 with eight runs, as do `/members?run=` and the oldest stamp;
  a made-up `run` gets the newest; `/api/llm-forecasts/clyfar/20261223_1800Z` is a 200;
  `/api/clyfar-forecast/experimental` is a 404 there, as it should be. Seven pages answer 200,
  and the served `forecast_air_quality.js`, `clyfarTree.js`, `clyfarModel.js`,
  `clyfar-forecast.css` and `weather-views.css` hash to the tag's blobs.
- **Seen in a browser, 390 and 1366 px** (the dev box, headless Chromium): live `.dev` after
  its deploy (sixteen loads) and basinwx.com from 22:51Z to 22:54Z, after its own (fourteen
  loads: the Clyfar page's three views, the weather and aviation pages in two each). On both,
  the feature in use: eight forecasts offered; a step to the one before in each view (its text
  in Industry and Forecasters, none in Public; "Run by run" back on run 000; the pane being
  read moved 0 px); the grid of eight forecasts; a split of the tree. On basinwx.com
  `?view=experimental` opens Public with three tabs and the full drawing stays hidden and
  empty; on `.dev` that tab draws it for the newest forecast. No failed request, console error
  or sideways scroll in any of it. Jest in the worktree: 2,377 pass, and CI was green on every
  head merged into `dev`.
- **Known, and left:** in Public, on a short page, the first step away from the newest
  forecast takes the LLM text away, so the grid moves once. An earlier forecast shows no day
  notes. Some of Ffion's older texts say "chance above 50 ppb" where the page says "share of
  runs": her words stand as written.

## 3. What needs John

1. **A look at it in use**, on basinwx.com and basinwx.dev (his plan: review after the deploy).
   Anything to change on basinwx.com before January is a hotfix (`CLAUDE.md`, "A hotfix": tried
   locally only, so go through each step with him).
2. **#673**, this reopen, by number; then **`.dev`'s deploy**, by name.
3. **The producer asks, P44 to P46** (`NWP-PRODUCER-HANDOFF-nov20.md` §0): paste §5's three
   notes at CHPC and OK each PR those sessions open; choose an option on clyfar #41 (the
   clustering: one large group and a lone member in 110 of 135 runs).
4. **Prod, both his as root:** `/var/run/reboot-required` is set (libc6; the box restarted its
   app by itself at 06:38Z on 24 Dec and does not reboot itself). #168's `--apply` and a cron:
   the dry run was 238,984 of 313,067 files, 16.2 GB, and the disk does not need it this month.
   A window for Clyfar's JSON or the LLM files, on either box, must leave three days: the
   eight forecasts and their texts are read from them.
5. **Merged branches, deleted only on his word for each:** `feat/clyfar-eight-forecasts`,
   `feat/clyfar-simple-tree`, `chore/strip-dev-2.5.10`, `chore/reopen-dev-2.5.10`,
   `chore/strip-dev-2.5.9`, `chore/reopen-dev-2.5.9`, `feat/clyfar-outlook-link-dev`,
   `docs/claude-md-hold-dec24`, `docs/handoff-dec23-freeze`, `fix/map-run-stale-answer` and,
   once merged, `chore/reopen-dev-2.5.11`. The dev box has worktrees for six of them in
   `~/worktrees`: `clyfar-eight-forecasts`, `clyfar-simple-tree`, `strip-2510`, `reopen-2511`,
   `reopen-259`, `handoff-dec23`.
6. **Carried, his to call, none urgent:** close #538 (the ozone chart is live on both boxes)?
   #552 part 3 (homepage tiles on Metric); dark mode (#355); the rest of #489; whether a file
   we hold can replace Open-Meteo on the roads cards; RRFS to `.com`; whether Public should
   show the text of an earlier forecast too (it would stop the one shift in §2).
7. **The Ozone tile turns grey at about 15:18Z on 26 Dec** unless an outlook is issued: the
   last is from 21 Dec, and an outlook lights the tile for five days. The rule, not a fault.

## 4. Microtasks, by where they run

**Dev box** (`/srv/ubair-website` as `deploy`; worktrees in `~/worktrees`)
1. After #673 merges: `.dev`'s deploy on John's OK, then `probe.py` and the Clyfar page at 390
   and 1366 px.
2. On John's word: delete the branches in §3.5 and remove their worktrees.
3. Whatever his look at the feature turns up: `dev` for `.dev`, the hotfix path for basinwx.com.

**Ops box** (`/var/www/ubair-website` as root, John)
1. Nothing to deploy. The reboot and #168's `--apply`, each on his word.

**CHPC** (notchpeak1)
1. The three notes in §5, in order. Nothing in the crontab changes for them.
2. Carried from 22 Dec: after a week, read `~/logs/rrfs_surface.log` for a long run that missed
   its slot (O9).

**ADS-B hub:** nothing open; `aircraft` was fresh on both boxes at 21:04Z.

## 5. Ready to paste

**CHPC.** Two facts first. The long outlook in production is **Clyfar's bundled Ffion 1.1.4**
(`clyfar`: `LLM-GENERATE.sh`, `templates/llm/prompt_body.md`), not `brc-ffion`. The website
text (the tabs) is **`brc-ffion`, pinned**: `brc-data-ops` `cron/run_ffion_tabs.sh` runs the
worktree `~/gits/brc-ffion-wt/tabs-4d2d7ad` and refuses any other commit. Each agent opens PRs
and waits for John's OK before a merge, a pull of a live tree or a pin move.

1. **notchpeak1, Claude Code in `~/gits/clyfar`** (P44, the outlook):

   > From the website, 24 Dec. Read `gh issue view 11 -R Bingham-Research-Center/brc-ffion` and `AGENTS.md`. The 18Z outlook of 22 Dec lowered Days 6–10 because "the clyfar012 signal disappeared": a member's number does not carry over between GEFS cycles (John). In a worktree, add a bundled Ffion 1.1.5 whose prompt forbids comparing a named member or singleton scenario with an earlier run and states "what would change the level" in ensemble terms only, and make `scripts/validate_llm_outlook.py` refuse a sentence with `clyfar\d{3}` beside run-to-run wording. 1.1.4 stays selectable and byte-identical. Replay the 12Z and 18Z CASEs of 22 Dec with uploads off and show me both outlooks. Open the PR as a Clyfar patch release; do not merge or switch the live revision without my OK. Then tell me what `brc-ffion` needs to mirror it.

2. **notchpeak1, Claude Code in `~/gits/brc-ffion`** (P44's tabs check and P45):

   > From the website, 24 Dec. Read `gh issue view 12 -R Bingham-Research-Center/brc-ffion`, issue 11 and `AGENTS.md`. The website (ubair-website #668, live on both hosts as v2.5.10) steps through the last eight Clyfar runs. In a branch: `build_site_digest` reads seven earlier runs for `clyfar.trend` (it reads three); a new tabs prompt version has the expert `clyfar.summary` say the eight-run range and direction in one sentence, inside its 120-word budget; `ffion/checks.py` refuses a named member beside run-to-run wording; mirror the 1.1.5 guardrail from clyfar once that PR exists. Unit tests, then one tabs run against `https://www.basinwx.dev` with no upload, and show me the three `clyfar.summary` texts. Open the PR; do not merge without my OK.

3. **notchpeak1, Claude Code in `~/gits/brc-data-ops`**, only after 2 has merged:

   > From the website, 24 Dec. brc-ffion's tabs change (issue 12) is merged at `<sha>`. Make the pinned worktree `~/gits/brc-ffion-wt/tabs-<sha7>`, open a PR that moves both pin lines in `cron/run_ffion_tabs.sh` to it, and after my OK merge, pull the live tree and check the next two scheduled issues on both hosts: the bytes, and that the expert text compares eight runs and names no member. Record it in `docs/OPS-BACKLOG.md`.

4. **Clyfar's clustering (P46, clyfar #41) is not ready to paste:** John picks an option there
   first.

**Ops box:** as root, start Claude Code in `/var/www/ubair-website`, then paste:

> Prod runs v2.5.10 (`f664102`) and is held there to the end of December; nothing to deploy. Context: `git fetch && git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec24.md`. The reboot and #168's `--apply` only on my OK.

**Dev box:** start Claude Code in `/srv/ubair-website` as `deploy`; it reads this file first
(`CLAUDE.md`, Start here).

## 6. Seen, not touched

- **UDOT's camera list answers 500 now and then** since 19:05Z on 23 Dec (the ops box: 51 of
  the five-minute refreshes by 16:50Z on 24 Dec; roads and stations are not affected). `.dev`'s
  error log has the same failure, at 16:50Z and 17:30Z on 24 Dec among its last lines. A
  failed refresh lets the list lapse for up to four minutes, and in that gap a `/roads` request
  asks UDOT itself, at most once a minute (#479).
- **`[Analytics] Failed to rotate log`** (ENOENT) in `.dev`'s error log, carried from 23 Dec:
  when `access.log` passes 10 MB every write in flight tries the same rename and all but the
  first fail; the log does rotate.
- **Not seen from either box:** CHPC's cron and the LLM login its outlook and Ffion jobs use.
