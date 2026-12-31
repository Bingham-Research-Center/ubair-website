# Sports Games Calendar

A calendar of the games played in the Uintah Basin and by its teams, kept as three files in
`public/reference/` and one script. John asked for it on 30 Dec 2026, so that what the sports
page shows can follow the games: which are on, where, and in time the weather at each.
**No page reads it yet.** This doc holds what is in it, where each fact came from, what it will
not say, and how to keep it current. Every date is 30 Dec 2026, Mountain time, unless it says
otherwise. **John's calls are his to change.**

## The plan

| Step | What | State |
|---|---|---|
| 1 | **Sources:** who publishes schedules, what each states, what its terms allow | `sports-sources.json`: 50 sources. A script reads 10, a person 13, and 27 are listed and left alone. Beside them, 73 pages on social networks that only a person may read |
| 2 | **Places:** where games can be played, each with a position and where the position came from | `sports-venues.json`: 36 sites |
| 3 | **The 2027 calendar:** what is known today, each event with its source | `sports-calendar-2027.json`: 377 events, 169 of them known to be in the Basin |
| 4 | **Keeping it current:** a script that reads the sources again and says what changed | `scripts/sports-calendar.js`, run by hand |
| 5 | **The sports page reads it** | not built: Quinten's page, on a branch until it is whole |

## John's calls (30 Dec 2026)

- **The Basin's edge.** For this calendar the Basin is Uintah and Duchesne counties, Daggett
  County (Manila, Dutch John), and the Colorado end (Rangely, Dinosaur). Meeker, Craig, Price
  and Heber are outside: each is over a divide and outside the weather the site covers. Manila
  High is followed as the five schools are. Rangely is in through the college's home games,
  a stage rally and its venues; Rangely's high school has no source yet (below).
- **Minor sports and social media.** He asked for a deeper search of both. It is "The deeper
  search" below: what it added, and why the social pages are a list for a person, not events.

## What is in it today

| What | How many | From |
|---|---|---|
| Varsity basketball of the six UHSAA schools (Altamont, Duchesne, Manila, Tabiona, Uintah, Union) | 130 games, 5 Jan to 20 Feb: 66 boys', 64 girls' | UHSAA's scoreboard |
| ...with the home side from a school's own calendar | 117 of the 130: 63 at a followed school's gym, 54 away | seven school calendars |
| Wrestling and swimming meets as each school lists them | 72: 21 Uintah's, 20 Union's, 17 Duchesne's, 13 Altamont's, and the Tournament of Champions at Western Park | the schools' calendars |
| Drill team and cheer, as each school lists them | 20: 7 Uintah's, 6 Union's, 5 Duchesne's, 2 Tabiona's. One is at home: Union hosts its region's drill on 11 Jan | the schools' calendars |
| Junior high basketball | 13 games: Tabiona's, the only ones any school publishes | Tabiona's calendar |
| Two Uintah girls' games UHSAA does not list | 2 | Uintah's calendar, by hand |
| State events and wrestling divisionals in the classes those schools play in | 72, 28 Jan to 29 May: 31 at a named site outside the Basin, 22 at "Home Sites", 19 with no site yet | UHSAA's calendar |
| First and last day of each season, by sport and class | 33 dates | UHSAA's calendar |
| Vernal Oilers junior hockey home games; Bull Riders Challenge; Dinosaur Roundup Rodeo | 13 games, 2 nights, 3 nights (17 to 19 June) | Vernal's community calendar |
| Uintah Recreation: races, league seasons, tournaments | 10 races (April to November), 7 league seasons, 2 tournaments, a climbing competition | the district's pages, by hand |
| Colorado Northwestern Community College home games at Rangely | 18: men's and women's basketball, wrestling | the college's schedule pages, by hand |
| Dinosaurland Cornhole Classic | 1 (21 to 23 Jan) | Western Park's page, by hand |
| Minor sports from the deeper search | 11: a fishing tournament at Manila, an archery sectional, two youth hockey tournaments, a bull riding, two trail races, a desert race, two off-road gatherings, a stage rally at Rangely | each organiser's own page, by hand |
| Varsity baseball, softball, boys' soccer, boys' volleyball | none: UHSAA's scoreboard listed no game for any school in the state on 15 to 20 Mar. The first contest is allowed on 8 Mar | UHSAA's scoreboard |

Of the 377 events, 169 are known to be in the Basin, 86 outside it, and for 122 the place is
not known (a state round at "Home Sites", a meet a school lists as away). January has 101 of
the 169, February 41, and March to November 27.

What it does not hold, and says so in its `coverage` list (40 entries): junior varsity,
sophomore and freshman games; junior high and middle school games other than Tabiona's;
single games of youth hockey, youth baseball or any community league; anything for Rangely
High, Uintah River High or Terra Academy; the county fairs, UBIC and the town rodeos; golf
tournaments and most fishing tournaments (their 2027 dates are not out); anything a school
does after the winter state tournaments; anything in the fall (UHSAA realigns for 2027-29 and
no schedule is out).

## What the calendar will not say

- **Who is at home, unless a source says so.** UHSAA's scoreboard names two schools and a
  time. The order is not home first: it listed "Provo, Uintah" for both legs of that pair's
  home-and-home series (12 Jan and 5 Feb 2027). The home side comes from a school's own
  calendar, in the school's words, or from a person. Where neither speaks it is `null`.
- **`inBasin` is true, false, or null for "not known".** Null is not false.
- **An empty day is "none listed" only inside `coverage`.** Each entry there says what was
  read, from which source, for which days, and when. Outside those days, and for everything
  marked `no source` or `not yet published`, the calendar does not know. A page never prints
  "no games today" for what nobody looked at.
- **A time is the source's.** "TBA" is `time: null`, which is not midnight. Most school
  calendars file a game as a whole day, so a game's time is UHSAA's; two published schedules
  give different times for one game in seven (below).
- **A date its organiser calls tentative is marked `tentative: true`**, and a page says so or
  leaves it out. One event has it today, a desert race whose organiser waits on a permit. A
  race its organiser marks "Pending", with two different days on two of its pages, is not an
  event at all yet.
- **No person.** A game is two teams, a day and a time. No player, coach or official is in any
  of the three files, and a test holds an event to a fixed list of fields.
- **Nothing from a publisher who said no.** MaxPreps forbids any automated reading, the
  Deseret News forbids republishing, ArbiterLive shuts scripts out. None is read by the
  script and nothing from them is in the files; a test holds that. The same goes for the
  social networks, and for the sites the deeper search met that say no in their terms or by
  naming Claude in `robots.txt` (below).

## The home side

Three things can give a game its home side, and `settle` in the script puts them in order:

1. **`keep`**, what a person confirmed and where they read it. It wins.
2. **`stated`**, what the event's own source says ("Vernal Oilers Home Game").
3. **`homeSaid`**, what each school's own calendar says of a game UHSAA lists, in the school's
   words: `"B & G Bball w/ Provo (UHS)"`. It counts only when every calendar that speaks says
   the same.

```bash
node scripts/sports-calendar.js homes --source uintah-high-calendar --year 2027 --write
```

Each school writes home and away its own way, and the sources file holds that as patterns
(`says`): Uintah "w/" and "@", Union "vs." and "@", Duchesne "w/" and "@", Altamont "vs" and
"@", Tabiona "@ Tabiona" and "Tabiona @", Manila "in Manila" and "Manila @". The command takes
a school's one entry for that day and kind of game, checks that its title names the opponent,
and records the title. No entry, two entries, another opponent, or a title that reads both
ways: nothing is recorded and the command says why.

A game whose home side is a followed school gets that school's own venue for the sport
(`venueBasis: "home team"`), from the school's `homeOf` entry in `sports-venues.json`. Today
that is basketball alone, in each school's gym. **The home fields for baseball, softball,
soccer, football, tennis and track are not recorded:** the map shows diamonds and fields at
each school, but which one a team plays on is for someone who knows to confirm.

A person settles what is left, in the calendar file, then runs the tidy:

```json
"keep": { "home": "Altamont", "why": "the athletic director, by phone, 4 Jan 2027" }
```

```bash
node scripts/sports-calendar.js tidy --year 2027 --write
```

`keep` may hold `home`, `venue` (a venue's id, or `null` with `place` and `inBasin` for a
neutral site not in the venues file), `inBasin`, `place`, `note` and `why`, and nothing else:
a day or a time is the source's, so a moved game is corrected at the school's end and read
again. Every later read keeps each `keep` and each `homeSaid`.

**Left for a person today:** 13 basketball games. Altamont and Tabiona each name the other as
host for all four of their games (three are recorded as split; on the fourth, 27 Jan,
Tabiona's entry names no sport, so a `keep` holds the home side open). Union's calendar
stopped at the end of January, so its six February games are unsaid. UHSAA lists Tabiona with
Wendover on 22 Jan and Duchesne's girls with Draper APA on 23 Jan, where the schools' own
calendars have those games on 16 Jan and 9 Jan.

## How well the sources agree

Before the school calendars were found, a second published schedule (the Deseret News's pages
for five schools' basketball teams, read once for this comparison; nothing from them is in the
files) was set against UHSAA's scoreboard, for the five schools of Duchesne and Uintah
counties from 1 Jan 2027:

| | Games |
|---|---|
| On UHSAA's scoreboard | 114 |
| On the second schedule | 110 |
| On both (same day, same two schools) | 106 |
| ...where UHSAA names the second schedule's home side first | 87 |
| ...where UHSAA names it second | 19 |
| ...where the two give the same time | 90 |

Against the schools' own calendars, for the same 106 games: the calendars give a home side
for 94, and it is the second schedule's in 92. The two that differ are Duchesne's away games
at North Summit, where the school's calendar carries the Coalville gym's address.

**No list is complete, and no two agree on everything.** `listed` in `coverage` means "UHSAA
lists these", not "these are all the games". The schools' calendars also disagree with one
another: Union has "Girls Wrestling @ Uintah" on 8 Jan and Uintah has that meet on 20 Jan.
Each event says whose calendar it is from.

## The deeper search (30 Dec 2026)

John asked for a deeper search "of events on social media and other minor sports". Four
helpers searched by theme (arena and motor sports; outdoor sports; clubs and leagues; schools
and the edge towns): about 185 searches, and 211 page requests to 72 sites in forty minutes,
each site's `robots.txt` first. Every date below was then read again from the saved page, and
a check holds each quoted phrase to the page it came from.

**What a search of social media can and cannot be.** Facebook, Instagram and X forbid
automated reading in their terms, so nothing here opened one of their pages. A search engine
does index them, so the helpers searched for each club's page and kept the address and the
page's name. That gives `socialPages` in the sources file: **73 pages of 66 organisations**,
each with what to look for there. They are for a person with an account, who reads the page
and enters what it says by hand; none is an event, and none was opened to check it is the
right page. Small rodeo committees, youth leagues and the school teams post there and nowhere
else, so this list is where most of the missing games are.

**What it added** (11 events, each from its organiser's own page, entered by hand):

| When | What | Where |
|---|---|---|
| 22 to 24 Jan | Burbot Bash, a fishing tournament; called off for weather or ice by its own rules | Flaming Gorge; check-in and ceremonies at Manila's rodeo grounds |
| 29 to 31 Jan | National Field Archery Association's Southwest indoor sectional | Wolf Pack Archery, Vernal |
| 29 to 31 Jan, 6 to 7 Feb | Two youth hockey tournaments (Frozen Basin, Frozen Mites) | Western Park's rink, Vernal |
| 19 to 20 Mar | Marvelous Xtreme Bull Madness, a PRCA bull riding | Western Park's indoor arena |
| 24 Apr, 25 Sep | Two trail races (McCoy Flats; Massey Meadow Madness) | south-west of Vernal; Dry Fork Canyon |
| 24 Apr, tentative | Dinosaur Dash, a desert race | Buckskin Hills, Vernal |
| 2 to 5 Jun, 10 to 12 Jun | Outlaw Jamboree and Vernal Rock Rally: guided rides, not contests | around Vernal |
| 24 to 25 Jul | Rally Colorado, a round of the national rally championship | the roads around Rangely |

It also added the 20 drill and cheer entries (rules on four school calendars already read),
eight places, 26 sources and the `coverage` notes that say where each missing kind of game is
published and when to look again.

**What it found and could not take.** Each is in the sources file with the reason, and most
are a few minutes' work for a person:

- **Sub-varsity games.** Uintah High's athletics site has a page for each team: 24 junior
  varsity, sophomore and freshman basketball games at Uintah High and 3 at Union for January
  and February. Its terms of use still cannot be read by any script, so nothing is taken until
  a person reads them in a browser.
- **Youth and high school club hockey.** The Saturday games at Western Park are on a schedule
  service whose `robots.txt` shuts scripts out.
- **A snow rallycross at Dutch John**, the one contest found there. Both sites that list it
  forbid automated tools in their terms.
- **Rangely High.** Colorado's association lists its games and shuts Claude out by name.
- **Daggett County's calendar.** Its `robots.txt` lets a plain script read the page and shuts
  it to the AI crawlers it names (John's call, below).
- **The town rodeos, the two county fairs, UBIC, the youth leagues, the middle schools:** on
  Facebook only, or behind registration portals that refuse a script.
- **Not out yet for 2027:** the speedway's race nights, golf tournaments at all three
  courses, the fishing tournaments at Starvation, disc golf, the wildlife agency's shoots.
  `coverage` has last year's dates for each and a month to look again.

## The sources

`sports-sources.json` has one entry for each, with what it states, what its terms say, and
how the calendar uses it (`use`: `script`, `hand`, or `not used`).

| Source | What it has | What it allows | Use |
|---|---|---|---|
| **UHSAA scoreboard, calendar, teams** (`uhsaa.org`) | Varsity team sports by day; season dates and state events; who fields which team | No terms posted; `robots.txt` does not shut them | script (teams: read once) |
| **School calendars:** Uintah, Union, Duchesne, Altamont | Every activity the school enters, in its shorthand, home and away in the title | Each school's events page gives the file to anyone ("Click to Download Calendar") | script |
| **School calendars:** Tabiona, Manila (boys' and girls' basketball) | The same, as public Google Calendars the school shows on its page | Read at the address Google gives a public calendar for other applications; Google's `robots.txt` shuts the site to crawlers. John's call, below | script |
| **Vernal Community Events** (Chamber of Commerce, on Trumba) | Every kind of community event; its sports are the Oilers, the bull riding and the rodeo | A feed offered for subscribing | script |
| **Uintah Recreation District** | Leagues (a season and its nights), tournaments, the year's races | `robots.txt` allows all | hand |
| **Uintah County Western Park** | Its own upcoming events | `robots.txt` allows all | hand |
| **Colorado Northwestern Community College** | A schedule page for each sport | Schedule pages allowed, 30 s apart; its plain-text export is shut | hand |
| **Nine organisers from the deeper search:** Burbot Bash, the archery association, Ashley Valley hockey, the bull riding, Mad Man Races, Bonneville Off Road Racing, Outlaw Jamboree, Vernal Rock Rally, Rally Colorado | One event or a short season each, on the organiser's own page | Each `robots.txt` allows the pages read; none posts terms against it | hand |
| **Deseret News** | Varsity schedules with the home side | Terms forbid republishing without written permission | not used |
| **MaxPreps** | UHSAA's schedule partner: every level | Terms forbid any automated reading | not used |
| **ArbiterLive** | Schools' public calendars | `robots.txt` shuts the whole site | not used |
| **Uintah High's athletics site** (`uhsutes.com`) | Junior varsity, sophomore and freshman games | `robots.txt` allows all; its terms cannot be read by a script | not used |
| **SCCA Utah Region; MotorsportReg** | A rallycross on snow at Dutch John | Terms forbid automated tools | not used |
| **Hockey schedules; Colorado's association; two youth baseball leagues** | Game-by-game schedules | `robots.txt` shuts scripts, or Claude by name | not used |
| **Daggett County; Roosevelt City** | Events calendars and their feeds | Feeds shut to robots; calendar pages shut to named AI crawlers | not used |
| **Union High's athletics site, Rangely schools, Duchesne County, Flaming Gorge's chamber, the towns of Rangely and Dinosaur** | Not read | Each refused a script (403, 406), or its `robots.txt` did | not used |
| Dinaland and Roosevelt golf courses, Starvation's park page, the wildlife agency, disc golf, the speedway, high school rodeo, Rangely's chamber and recreation district, the Ute Tribe, Terra Academy, Roosevelt City recreation, a bowling centre | Looked at: nothing dated for 2027 that could be taken | | not used |

A site that refused a script was left alone: nothing was worked round.

**Slips, for the record.** Five, none of which left anything in the files:

1. The college's plain-text export was fetched twice before its `robots.txt` had been read
   (the schedule pages themselves are what the entries cite).
2. The first look at `uintah.net` met a browser check that later requests did not.
3. In the deeper search the reader checked each `robots.txt` under the script's own name and
   not under Claude's. Ten sites shut Claude out by name, wholly or for the page asked, and
   24 of their pages were read before that was seen (Daggett County's calendar 11, Utah
   Swimming 3, Special Olympics Utah 2, Roosevelt City's calendar 2, and one each from
   Colorado's association, two hockey sites, two baseball leagues and a swim-team service).
   Three of Roosevelt City's calendar feeds were read as well; its `robots.txt` shuts them in
   a spelling that differs by one capital letter. The reader now obeys every group that names
   Claude or Anthropic, and those sites are marked.
4. Two MotorsportReg pages were read before its terms, which forbid it.
5. A helper read eleven pages of `uhsutes.com`, a site this doc already said would not be
   read until its terms were. It is on the reader's never-ask list now.

**From a feed, only what a rule names is taken** (`take` in the sources file: a pattern for the
title, and what such an event is). Vernal's community calendar holds 85 events and yields 18;
the bingo stays behind. A new sport or club on a feed is one new rule: drill and cheer were
seven rules on four feeds.

## The places

`sports-venues.json` lists a site, not a single field: a school campus, a ball park, an arena,
a course, a trailhead. Each has `lat`, `lon`, `setting` (indoor, outdoor or both), `area`
(Uintah County, Duchesne County, Daggett County, or the Colorado end) and `coordinateSource`.
There are 36: 19 in Uintah County, 11 in Duchesne County, 3 in Daggett County, 3 at Rangely.

- **Positions are read, not typed:** the centre of the school, park or course as
  OpenStreetMap maps it (© OpenStreetMap contributors, Open Database Licence), by a script
  from the saved answer. Each Utah school's point was compared with the state's school list
  (Utah State Board of Education, through UGRC): all within 300 m but one. **The state's point
  for Tabiona High is in Roosevelt, 61 km off** (another "10 N Main St"), so the map's is
  used. Uintah River High is not named on the map and has the state's point alone; Rangely
  High's is the federal school list's, with a mapped running track 138 m away.
- `mapped` is what the map draws on a site (a football field with a track, ball diamonds),
  not a list of what is played there.
- `homeOf` says which team is at home there, sport by sport. It is what turns a home side
  into a venue.
- An event's `place` is the spot as its source words it ("Western Park Ice Arena", "Hefley
  Arena"), with or without a venue.
- **Eight came with the deeper search:** Buckskin Hills, McCoy Flats, Massey Meadow, the
  three state parks (Red Fleet, Steinaker, Starvation), Manila's rodeo grounds, and Flaming
  Gorge Resort at Dutch John. Three have a point that stands for a wider place, and say so in
  their `note`: Buckskin Hills is not drawn on the map as one thing, so its point is its
  tubing hill, 1.2 km from the speedway; McCoy Flats is its campground; Massey Meadow is its
  camping area.
- **Not confirmed:** whether the district's "Ashley Valley Softball Fields" are the diamonds
  at Ashley Valley Community Park, and where "the Uintah Recreation turf" is. Events there
  have the place in words, `inBasin: true`, and no venue. Wolf Pack Archery, the stage rally
  and the two off-road gatherings have a place in words and no venue either.

## Keeping it current

```bash
C=~/sports-cache      # pages and feeds are kept here, and reused for 20 hours
# UHSAA: what would change (nothing is written without --write)
node scripts/sports-calendar.js uhsaa --from 2027-03-08 --to 2027-05-29 \
    --sports baseball,softball,boys-soccer,boys-volleyball --cache $C
node scripts/sports-calendar.js uhsaa-calendar --cache $C
# each school: who is at home, then its own meets and games
node scripts/sports-calendar.js homes --source duchesne-high-calendar --year 2027 --cache $C
node scripts/sports-calendar.js ical --source duchesne-high-calendar --year 2027 --cache $C
node scripts/sports-calendar.js ical --source vernal-community-calendar --year 2027 --cache $C
# after an edit by hand, and before a commit
node scripts/sports-calendar.js tidy --year 2027 --write
node scripts/sports-calendar.js check
```

- **A read replaces only what it read:** that source's events, for those sports on those days
  (a feed: from today on, since a feed drops what is past). Events a person entered
  (`entered: "hand"`, each with the source's own words in `quote`), other sources' events,
  every `keep` and every `homeSaid` stay. It prints what is new, changed and no longer listed,
  and writes nothing if a row cannot be read or a school of ours appears in another class.
- **It stops at the first answer that is not a 200** and never retries.
- **When, for the script:** the school calendars weekly while a season runs (a school fills
  its calendar a month or so ahead); UHSAA's basketball weekly until 6 March (pairings for
  state rounds appear after each bracket reveal); spring from February, since nothing was
  posted on 30 Dec; `uhsaa-calendar` when UHSAA posts 2027-28; `uhsaaTeams` each August, with
  the new regions.
- **When, for a person:** the organisers post their year in their own season. January: the
  speedway, the Burbot Bash in the week before (ice), the wildlife agency's ice-fishing list,
  disc golf. February: Dinaland's tournaments, Rangely's rally. March: Roosevelt's golf
  course, the youth baseball leagues. April to May: Starvation's summer tournaments, the
  shoots, the fairs. Summer: the rodeo association's and the college's 2027-28 schedules.
  Each `not used` source says its month in `how`.
- **By hand, and through a pull request**, like any other change. A timer would need
  somewhere to write that is not the git checkout (a pull that finds the tree changed stops a
  deploy), so none is set up: John's call, below.
- **Hand entries** are in `sports-calendar-2027.json` itself. Add one with `entered: "hand"`,
  its `source`, the page's address, the day it was read and the page's own words in `quote`;
  a date the organiser calls tentative gets `tentative: true`. An event read from a social
  page goes in the same way, once its organiser has an entry in `sources` with `use: "hand"`.
- **Before reading a new site:** its `robots.txt` (every group, the ones naming Claude among
  them), then its terms, then the page. A person's browser is not a script: what a site shuts
  to scripts, a person may still read and enter by hand.

## What it costs

Measured 30 Dec 2026 on the dev box.

| | |
|---|---|
| The calendar file | 219 KB, 27 KB gzipped: one static file, no route, no restart |
| The venues and sources files | 15 KB and 79 KB (16 KB gzipped) |
| A page view | nothing new on the server: `public/` is served as it is |
| A read of basketball, 1 Jan to 6 Mar (56 days, two teams) | 112 requests to uhsaa.org, one at a time, 3 s apart: about 8 minutes. Each page is about 470 KB of HTML (about 150 KB on the wire) |
| The same read from the cache | 0.5 s, 92 MB of memory at its peak |
| A read of spring, 8 Mar to 29 May, four sports | 288 requests, about 20 minutes |
| The eight feeds | one request each; 1.1 MB in all, Tabiona's 640 KB of it (it holds years) |
| `check` | under 0.1 s |
| The deeper search, once | 211 page requests to 72 sites and 83 `robots.txt` files in forty minutes, never two to one site within 4 s; 47 MB kept in a scratch folder, none of it in the repo |

No request of a visitor reaches any of these sites: the script runs by hand, away from the app.

## For the sports page

Nothing here draws. When the page comes to read it:

- Fetch `/public/reference/sports-calendar-2027.json` and `sports-venues.json`; join an event's
  `venue` to the venue's `lat` and `lon` for the weather at that place and hour.
- Say "at" only when `home` is set: `Provo at Uintah, 7:00 pm`. Otherwise the two schools and
  the time, with no place.
- An event with `title` and no pairing is a school's own entry: show the title with the team
  (`teams[0]`), as that school wrote it.
- A `league season` is a span of weeks with its nights in `note`, not a game on its first day.
- `kind: "event"` is a gathering with no contest (two off-road rallies, a climbing day).
  `tentative: true` is said on the page, or the event is left out.
- A venue's `setting` says whether weather reaches the game at all: a gym is `both` (the
  campus) or `indoor`; 20 of the 36 are `outdoor`. Of the events with a venue in the Basin,
  146 are at a school, an arena or a rink, and 8 are at an outdoor place.
- Decide what to print for an empty day from `coverage`, never from the event list alone.
- Text from the files is text, never HTML.
- Per `CLAUDE.md`, nothing unfinished goes on `dev`: the part stays on a branch, or hidden,
  until the data behind it is whole enough to show.

## Not decided

1. **The Google Calendars.** Tabiona's and Manila's school calendars are public Google
   Calendars. The script reads each as a subscribed calendar does, one request, at the address
   Google gives for that; Google's `robots.txt` shuts the site to crawlers. If John would
   rather a person read them, the three sources change to `hand` and their 48 statements and
   15 events are re-entered by hand.
2. **Calendars that name AI crawlers.** Daggett County and Roosevelt City let a plain script
   read their calendar pages, ten seconds apart, and shut them to the AI crawlers they name,
   ClaudeBot among them. The script in this repo is a plain script; a Claude session running
   it, or reading the page itself, is closer to what they named. Nothing of theirs is in the
   files. If John wants them, the choice is a timer that runs with no Claude in it, or a
   person.
3. **A timer.** Whether the dev box reads the sources on a schedule, and where it writes.
4. **Who reads the social pages, and how often.** Seventy-three pages are a lot for one
   person; the twenty that matter most are the school teams, the fairs and the youth leagues.
5. **Who to tell.** UHSAA posts no terms; a note saying what is read and how often costs one
   email. Union's athletic director could give a calendar that reaches past January, and
   Uintah's could say whether `uhsutes.com` may be read for the lower levels. The script sends
   a plain name (`sports-calendar-script/1`); `SPORTS_CALENDAR_USER_AGENT` sets one with a
   contact address.
6. **Rangely High.** Colorado's association; the district's page refused a script and the
   association's site shuts Claude out. It needs a person before a single game can go in.
7. **What counts.** Races, rodeo nights, league seasons and a cornhole tournament are in,
   since weather matters to them; a father-daughter dance and swim lessons on the same pages
   are not. State rounds played outside the Basin are in, marked so. The deeper search added
   two gatherings with no contest (guided off-road rides), as `kind: "event"`: out they come
   if the calendar is for contests only.

## Code map

| File | What |
|---|---|
| `public/reference/sports-calendar-2027.json` | `coverage`, `seasons`, `events`, one to a line. Written by the script; a person adds `keep`, and events with `entered: "hand"` |
| `public/reference/sports-venues.json` | The places. Kept by hand |
| `public/reference/sports-sources.json` | The sources, with each feed's `take` rules and each school's `says`; `uhsaaTeams` (class, region and teams of the six schools); `socialPages`, the pages a person may read and a script may not. Kept by hand |
| `scripts/sports-calendar.js` | `uhsaa`, `uhsaa-calendar`, `ical`, `homes`, `tidy`, `check`. Nothing but Node. `settle` is the rule for home side, venue and `inBasin`; `checkCalendar` is every check; `onSocialNetwork` is why no feed or scripted event can come from a social network |
| `server/__tests__/sportsCalendar.test.js` | The readers on rows of uhsaa.org and events of two feeds as served on 30 Dec 2026 (`fixtures/uhsaa_*.html`, `*_calendar_*.ics`), the rules, and the three files as they ship: no faults, nothing from a source marked `not used`, nothing from a social network, every address on its own source's site, the script asks no site but the ones marked `script` |

### An event

| Field | |
|---|---|
| `id` | `uhsaa-<contest id>` for a scoreboard game (the same game keeps it if it moves); `<source>-<the feed's id>` for a feed's event; `uhsaa-cal-…` for a state event |
| `date`, `time`, `endDate` | A local day in the Basin (`America/Denver`), a clock time or `null`, the last day of an event of several |
| `kind` | `game`, `meet`, `tournament`, `championship`, `rodeo`, `race`, `league season`, `event` |
| `sport`, `gender`, `level` | `level` is `varsity`, `junior varsity`, `sophomore`, `freshman`, `high school` (a school's team at a level its source does not state), `junior high`, `youth`, `junior`, `adult`, `college`, `professional` or `open` |
| `teams`, `classes` | A game's two teams as the source names them, in its order (which says nothing of who is at home), and for a UHSAA game each one's class; for a school's own entry, the school |
| `title` | For anything that is not a pairing, as the source words it |
| `home`, `venue`, `venueBasis`, `inBasin` | Worked out by `settle`; see "The home side" |
| `stated`, `homeSaid`, `keep` | What the event's source states of the place; what schools' calendars say of the home side; what a person confirmed |
| `place`, `note` | The spot as the source words it; anything a reader needs told |
| `tentative` | `true` when the organiser calls the date tentative, on an event a person entered; left out otherwise |
| `source`, `sourceUrl`, `retrieved` | The source's id, the page it was read from, and the day |
| `entered` | `script` or `hand`; a hand entry carries `quote`, the source's own words |

### A social page

`organisation`, `town`, `lookFor` (what its dates would add), `network`, `url`, and `checked`,
the day a search found it. Not opened, so not verified.
