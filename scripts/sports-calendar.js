#!/usr/bin/env node
/**
 * sports-calendar.js: keep the calendar of games played in the Uintah Basin and by its teams,
 * public/reference/sports-calendar-<year>.json (docs/features/SPORTS-GAMES-CALENDAR.md).
 *
 *   node scripts/sports-calendar.js check
 *        the calendar, the venues and the sources agree with each other (the same checks
 *        Jest runs); exits 1 with a list when they do not
 *   node scripts/sports-calendar.js uhsaa --from 2027-01-01 --to 2027-03-06 --sports basketball
 *        read UHSAA's scoreboard, one page a day for each sport, and say what would change
 *        in the calendar; with --write, change it
 *   node scripts/sports-calendar.js uhsaa-calendar --page saved.html
 *        read UHSAA's calendar page (state events, first and last dates of each season) and
 *        say what would change; with --write, change it. Without --page it asks uhsaa.org.
 *   node scripts/sports-calendar.js ical --source vernal-community-calendar --year 2027
 *        read a source's iCalendar feed (its `feed` in the sources file) and take the events
 *        its `take` rules name; say what would change, and with --write, change it
 *   node scripts/sports-calendar.js homes --source uintah-high-calendar --year 2027
 *        read a school's own calendar and record what it says of who is at home in the games
 *        the calendar already holds (`homeSaid`), in the school's words
 *   node scripts/sports-calendar.js tidy
 *        after an edit by hand: work out each game's venue again from its `keep`, put the
 *        events in order and check them; with --write, write the file
 *
 *   --year 2027          which calendar file (default: the year of --from, or this year)
 *   --cache <dir>        keep each page fetched here, and reuse one younger than
 *                        --max-age-hours (default 20), so a second run asks UHSAA for nothing
 *   --pause <seconds>    wait between two requests (default 3; never under 1)
 *   --write              write the calendar (without it nothing on disk changes but the cache)
 *
 * What it never does:
 *   - ask an outside site from a page view: it runs by hand or from a timer, one request at a
 *     time, and stops at the first answer that is not a 200;
 *   - touch an event a person entered (`entered: "hand"`), or a field a person fixed (`keep`);
 *   - give a game a home side or a venue it was not told. UHSAA's scoreboard names two
 *     schools and a time: not who is at home, and no place (see `settle`). A game read from
 *     it has `home: null` until a school's own calendar says who is at home (`homes`), or a
 *     person does (`keep`);
 *   - read a feed the sources file does not mark for a script, or take from one an event no
 *     rule there names. MaxPreps, the Deseret News and ArbiterLive are not read at all: their
 *     terms forbid it, and the sources file says so of each. Nor is any social network: the
 *     pages where clubs post their dates are listed there (`socialPages`) for a person to read.
 *
 * Nothing but Node: no package, so it runs in a worktree with no node_modules.
 */

import { promises as fsp } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const TIME_ZONE = 'America/Denver';

/**
 * The UHSAA schools the calendar follows, as UHSAA's pages name them (uhsaa.org/teams, read
 * 30 Dec 2026): the five of Duchesne and Uintah counties, and Manila in Daggett County, which
 * John drew inside the Basin's edge on 30 Dec 2026 with Dutch John, Rangely and Dinosaur.
 * Rangely's high school plays in Colorado's association and is on none of UHSAA's pages.
 */
export const BASIN_TEAMS = Object.freeze(['Altamont', 'Duchesne', 'Manila', 'Tabiona', 'Uintah', 'Union']);

/**
 * The sports UHSAA's scoreboard carries, with the query it wants for each. `sid` is its
 * number for boys (1) or girls (2). Lacrosse is left out: no Basin school fields a team.
 * Meets (wrestling, swimming, track, golf, tennis, cross country) are not on the scoreboard.
 */
export const SCOREBOARD_SPORTS = Object.freeze([
    { key: 'boys-basketball', sport: 'basketball', gender: 'boys', sid: 1, name: 'Basketball', season: 'Winter' },
    { key: 'girls-basketball', sport: 'basketball', gender: 'girls', sid: 2, name: 'Basketball', season: 'Winter' },
    { key: 'baseball', sport: 'baseball', gender: 'boys', sid: 1, name: 'Baseball', season: 'Spring' },
    { key: 'fall-baseball', sport: 'baseball', gender: 'boys', sid: 1, name: 'Baseball', season: 'Fall', byKeyOnly: true },
    { key: 'softball', sport: 'softball', gender: 'girls', sid: 2, name: 'Softball', season: 'Spring' },
    { key: 'boys-soccer', sport: 'soccer', gender: 'boys', sid: 1, name: 'Soccer', season: 'Spring' },
    { key: 'girls-soccer', sport: 'soccer', gender: 'girls', sid: 2, name: 'Soccer', season: 'Fall' },
    { key: 'boys-volleyball', sport: 'volleyball', gender: 'boys', sid: 1, name: 'Volleyball', season: 'Spring' },
    { key: 'girls-volleyball', sport: 'volleyball', gender: 'girls', sid: 2, name: 'Volleyball', season: 'Fall' },
    { key: 'football', sport: 'football', gender: 'boys', sid: 1, name: 'Football', season: 'Fall' },
]);

/**
 * `--sports basketball` means both basketball entries; a key names one. 1A plays baseball in
 * the fall, on a scoreboard of its own: that one is asked for by its key, `fall-baseball`.
 */
export function sportsNamed(names) {
    const wanted = new Set(names.map((name) => name.trim().toLowerCase()).filter(Boolean));
    const found = SCOREBOARD_SPORTS.filter((entry) => wanted.has(entry.key) || (wanted.has(entry.sport) && !entry.byKeyOnly));
    const known = new Set(found.flatMap((entry) => [entry.key, entry.sport]));
    const unknown = [...wanted].filter((name) => !known.has(name));
    if (unknown.length) throw new Error(`Not a scoreboard sport: ${unknown.join(', ')}`);
    return found;
}

const SOURCE_SCOREBOARD = 'uhsaa-scoreboard';
const SOURCE_UHSAA_CALENDAR = 'uhsaa-calendar';
const SCOREBOARD = 'https://uhsaa.org/scores/';
const UHSAA_CALENDAR = 'https://uhsaa.org/calendar/';
// A plain name, not a browser's: set SPORTS_CALENDAR_USER_AGENT to one with a contact address.
const USER_AGENT = process.env.SPORTS_CALENDAR_USER_AGENT || 'sports-calendar-script/1';
const FETCH_TIMEOUT_MS = 30 * 1000;

/* ------------------------------------------------------------------ *
 * Dates. Every date in the calendar is a local day in the Basin, as text.
 * ------------------------------------------------------------------ */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day written YYYY-MM-DD. */
export function isIsoDate(text) {
    const match = ISO_DATE.exec(String(text));
    if (!match) return false;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * Each day from `from` to `to`, both included, without the Sundays: UHSAA's scoreboard listed
 * no game on any of the four Sunday pages looked at (10 and 24 Jan and 7 Feb 2027, read 30 Dec
 * 2026), and a page not asked for is a request UHSAA is spared.
 */
export function daysBetween(from, to, { skipSundays = true } = {}) {
    if (!isIsoDate(from) || !isIsoDate(to)) throw new Error(`Not dates: ${from} to ${to}`);
    if (from > to) throw new Error(`${from} is after ${to}`);
    const days = [];
    for (let time = Date.parse(`${from}T00:00:00Z`); time <= Date.parse(`${to}T00:00:00Z`); time += 86400000) {
        const date = new Date(time);
        if (skipSundays && date.getUTCDay() === 0) continue;
        days.push(date.toISOString().slice(0, 10));
    }
    return days;
}

/** UHSAA writes a day as 1_5_2027 in its address. */
export function scoreboardUrl(entry, isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number);
    return `${SCOREBOARD}?sid=${entry.sid}&sport=${entry.name}&season=${entry.season}&date=${month}_${day}_${year}`;
}

/* ------------------------------------------------------------------ *
 * Reading UHSAA's scoreboard page
 * ------------------------------------------------------------------ */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(text) {
    return String(text).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code) => {
        if (code[0] === '#') {
            const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
            return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
        }
        return ENTITIES[code.toLowerCase()] ?? whole;
    });
}

const plain = (html) => decodeEntities(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/**
 * "1/5/2027 7:00 PM" as { date: '2027-01-05', time: '19:00' }. A day with no clock time (or
 * "TBA") has `time: null`: the hour is not known, which is not midnight.
 */
export function parseScoreboardWhen(text) {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*([AP])\.?M\.?)?/i.exec(String(text).trim());
    if (!match) return null;
    const [, month, day, year, hour, minute, half] = match;
    const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    if (!isIsoDate(date)) return null;
    if (hour === undefined) return { date, time: null };
    const twelve = Number(hour);
    if (twelve < 1 || twelve > 12 || Number(minute) > 59) return null;
    const hours = (twelve % 12) + (half.toUpperCase() === 'P' ? 12 : 0);
    return { date, time: `${String(hours).padStart(2, '0')}:${minute}` };
}

/**
 * The games on one scoreboard page, in the page's order. Each is the two schools as UHSAA
 * names them, in its order, with what it says of the class and the score. A row this cannot
 * read is returned in `unread`, never guessed at. Linear in the size of the page.
 */
export function parseScoreboard(html) {
    const games = [];
    const unread = [];
    const rows = String(html).match(/<tr class="uhsaa-game-row"[\s\S]*?<\/tr>/g) ?? [];
    for (const row of rows) {
        const when = parseScoreboardWhen(plain(/<td class="uhsaa-game-meta">([\s\S]*?)<\/td>/.exec(row)?.[1] ?? ''));
        const schools = [...row.matchAll(/<div class="uhsaa-school">([\s\S]*?)<\/td>/g)].map(([, cell]) => {
            const division = /<span class="uhsaa-division">([\s\S]*?)<\/span>/.exec(cell);
            const link = /<a\b[^>]*>([\s\S]*?)<\/a>/.exec(cell);
            const name = link ? plain(link[1]) : plain(division ? cell.replace(division[0], ' ') : cell);
            return { name, division: (division ? plain(division[1]).replace(/^Division\s+/i, '') : '') || null };
        });
        const scores = [...row.matchAll(/<td class="uhsaa-score">([\s\S]*?)<\/td>/g)].map(([, cell]) => plain(cell));
        const contestId = /contestid=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/i.exec(row)?.[1]?.toLowerCase() ?? null;
        if (!when || schools.length !== 2 || schools.some((school) => !school.name) || !contestId) {
            unread.push(plain(row).slice(0, 200));
            continue;
        }
        games.push({
            contestId,
            date: when.date,
            time: when.time,
            teams: schools.map((school) => school.name),
            divisions: schools.map((school) => school.division),
            scores: scores.length === 2 && scores.every((score) => /^\d+$/.test(score)) ? scores.map(Number) : null,
        });
    }
    return { games, unread, isScoreboard: /uhsaa-scoreboard-page/.test(html) };
}

/* ------------------------------------------------------------------ *
 * From a scoreboard game to a calendar event
 * ------------------------------------------------------------------ */

/** The venue a team plays a sport at when it is at home, or null when the registry has none. */
export function homeVenue(venues, team, sport, gender) {
    const matches = venues.filter((venue) => (venue.homeOf ?? []).some((home) => home.team === team
        && home.sports.includes(sport)
        && (!home.gender || home.gender === gender)));
    return matches.length === 1 ? matches[0] : null;
}

/**
 * One scoreboard game as a calendar event, or null when no Basin school is in it. The two
 * schools stay in UHSAA's order, which says nothing of who is at home.
 */
export function scoreboardEvent(game, entry, { retrieved, basinTeams = BASIN_TEAMS }) {
    if (!game.teams.some((team) => basinTeams.includes(team))) return null;
    return {
        id: `uhsaa-${game.contestId}`,
        date: game.date,
        time: game.time,
        kind: 'game',
        sport: entry.sport,
        gender: entry.gender,
        level: 'varsity',
        teams: [...game.teams],
        classes: [...game.divisions],
        home: null,
        venue: null,
        venueBasis: null,
        inBasin: null,
        source: SOURCE_SCOREBOARD,
        sourceUrl: scoreboardUrl(entry, game.date),
        retrieved,
        entered: 'script',
    };
}

/**
 * A school of ours by name but not by class: another state's "Union", or a class UHSAA has
 * changed since `uhsaaTeams` was read. Either way a person looks before it goes in.
 */
export function strangers(game, entry, uhsaaTeams) {
    return game.teams
        .map((team, index) => ({ team, division: game.divisions[index], expected: uhsaaTeams.schools?.[team]?.classIn?.[entry.sport] ?? uhsaaTeams.schools?.[team]?.class }))
        .filter(({ expected, division }) => expected !== undefined && division !== expected);
}

/** What a person may fix on an event the script reads, in `keep`. `why` says where they read it. */
export const KEEP_FIELDS = Object.freeze(['home', 'venue', 'inBasin', 'place', 'note', 'why']);

/** What a reader may record that its source states about where an event is, in `stated`. */
export const STATED_FIELDS = Object.freeze(['home', 'venue', 'place', 'inBasin']);

/**
 * Where an event the script read is played: its home side, venue and `inBasin`, worked out
 * again from scratch each time from what the source states (`stated`) and what a person has
 * confirmed (`keep`, which wins).
 *
 * UHSAA's scoreboard does not say who is at home. On 30 Dec 2026 it named "Provo, Uintah"
 * for both legs of that pair's home-and-home series (12 Jan and 5 Feb 2027), and in the
 * Basin's 2027 basketball games the school it names first was the visitor in 19 of 106 (the
 * feature doc has the count). So a game from it states nothing, has `home: null`, and is
 * known to be in the Basin only when both schools are, until a person records the home side:
 *
 *     "keep": { "home": "Uintah", "why": "Uintah High's posted schedule, read 4 Jan 2027" }
 *
 * The game then gets that school's own venue for the sport (`venueBasis: "home team"`), and
 * a game at a neutral site gets the venue the person names in `keep.venue` (`"stated"`). A
 * feed that does say where an event is (a calendar's "Home Game" at a named arena) has that
 * in `stated`, and the venue is `"stated"` from the start.
 *
 * Between the two stands `homeSaid`: what each school's own calendar says of a game UHSAA
 * lists ("B & G Bball w/ Provo (UHS)"), in the school's words. It gives the home side only
 * when every calendar that speaks says the same; two schools that each name the other as
 * host leave it null, with both statements on the event for a person to settle in `keep`.
 * `inBasin` is true, false, or null for "not known": never a guess.
 */
export function settle(event, { venues, basinTeams = BASIN_TEAMS }) {
    if (event.entered !== 'script') return event;
    const keep = event.keep ?? {};
    const stated = event.stated ?? {};
    const teams = event.teams ?? [];
    const ours = (team) => basinTeams.includes(team) || venues.some((venue) => (venue.homeOf ?? []).some((home) => home.team === team));
    // What other sources say of the home side counts only when they all say the same.
    const said = [...new Set((event.homeSaid ?? []).map((statement) => statement.home))];
    const home = keep.home !== undefined ? keep.home : (stated.home ?? (said.length === 1 ? said[0] : null));
    let venue = null;
    let venueBasis = null;
    if (keep.venue !== undefined) {
        venue = keep.venue;
        venueBasis = venue === null ? null : 'stated';
    } else if (stated.venue) {
        venue = stated.venue;
        venueBasis = 'stated';
    } else if (home !== null && ours(home)) {
        venue = homeVenue(venues, home, event.sport, event.gender)?.id ?? null;
        venueBasis = venue === null ? null : 'home team';
    }
    let inBasin = null;
    if (venue !== null) inBasin = venues.find((item) => item.id === venue)?.inBasin ?? null;
    else if (keep.inBasin !== undefined) inBasin = keep.inBasin;
    else if (keep.venue === null) inBasin = null;
    else if (home !== null && ours(home)) inBasin = true;
    // A UHSAA game (each school has its class) at a school that is not ours is away.
    else if (home !== null && Array.isArray(event.classes) && event.classes.length === 2) inBasin = false;
    else if (event.kind === 'game' && teams.length === 2 && teams.every(ours)) inBasin = true;
    else if (stated.inBasin !== undefined) inBasin = stated.inBasin;
    const settled = { ...event, home, venue, venueBasis, inBasin };
    const place = keep.place !== undefined ? keep.place : stated.place;
    if (place !== undefined && place !== null) settled.place = place;
    else delete settled.place;
    if (keep.note !== undefined) settled.note = keep.note;
    else delete settled.note;
    return settled;
}

const eventOrder = (a, b) => a.date.localeCompare(b.date)
    || (a.time ?? '99:99').localeCompare(b.time ?? '99:99')
    || (a.sport ?? '').localeCompare(b.sport ?? '')
    || a.id.localeCompare(b.id);

/**
 * Put one source's fresh events into the calendar. Within what was read (`covers(event)`)
 * the source's old events go and the fresh ones come; outside it, and for every other source
 * and every event a person entered, nothing changes. A `keep` set by a person, and what the
 * schools' calendars said of the home side (`homeSaid`), stay on an event that is still
 * listed, and every game is settled again (`settle`).
 */
export function mergeEvents(calendar, fresh, { source, covers, venues }) {
    const freshIds = new Set(fresh.map((event) => event.id));
    const before = new Map(calendar.events.map((event) => [event.id, event]));
    const isOurs = (event) => event.source === source && event.entered === 'script';
    const stays = calendar.events.filter((event) => !(isOurs(event) && (covers(event) || freshIds.has(event.id))));
    const taken = new Set(stays.map((event) => event.id));
    const clash = fresh.filter((event) => taken.has(event.id)).map((event) => event.id);
    if (clash.length) throw new Error(`An event of another source has the same id: ${clash.join(', ')}`);
    const added = [];
    const changed = [];
    const merged = fresh.map((event) => {
        const old = before.get(event.id);
        if (!old) {
            const first = settle(event, { venues });
            added.push(first);
            return first;
        }
        const next = settle({ ...event, ...(old.homeSaid ? { homeSaid: old.homeSaid } : {}), ...(old.keep ? { keep: old.keep } : {}) }, { venues });
        const same = ['date', 'endDate', 'time', 'title', 'teams', 'home', 'venue', 'place'].every((field) => JSON.stringify(old[field]) === JSON.stringify(next[field]));
        if (!same) changed.push({ before: old, after: next });
        return next;
    });
    const dropped = calendar.events.filter((event) => isOurs(event) && covers(event) && !freshIds.has(event.id));
    return {
        calendar: { ...calendar, events: [...stays, ...merged].sort(eventOrder) },
        added,
        changed,
        dropped,
    };
}

/* ------------------------------------------------------------------ *
 * Reading UHSAA's calendar page: state events, and when each season starts and ends
 * ------------------------------------------------------------------ */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * "Feb 19 & Feb 20", "Mar 1 - Mar3", "May 13 - May 15" or "Feb 6" as first and last day. The
 * page gives no year: a school year runs from July, so January to June is its second year.
 */
export function parseCalendarDates(text, firstYear) {
    const stated = /\((20\d\d)\)/.exec(text)?.[1];
    const days = [...String(text).matchAll(/\b([A-Z][a-z]{2})\s*(\d{1,2})\b/g)].map(([, month, day]) => {
        const index = MONTHS.indexOf(month);
        if (index < 0) return null;
        const year = stated ? Number(stated) : (index >= 6 ? firstYear : firstYear + 1);
        const date = `${year}-${String(index + 1).padStart(2, '0')}-${day.padStart(2, '0')}`;
        return isIsoDate(date) ? date : null;
    });
    if (!days.length || days.includes(null)) return null;
    return { date: days[0], endDate: days.length > 1 && days.at(-1) !== days[0] ? days.at(-1) : null };
}

const CLASS = /^[1-6]A$/;

/** "2A, 3A, 4A | Boys | Wrestling" as classes, gender and sport; "All Class" is every class. */
export function parseCalendarMeta(text) {
    const parts = String(text).split('|').map((part) => part.trim()).filter(Boolean);
    let classes = null;
    let gender = null;
    const rest = [];
    for (const part of parts) {
        const listed = part.split(',').map((item) => item.trim());
        if (listed.every((item) => CLASS.test(item))) classes = listed;
        else if (/^All Class$/i.test(part)) classes = ['1A', '2A', '3A', '4A', '5A', '6A'];
        else if (/^(Boys|Girls)$/i.test(part)) gender = part.toLowerCase();
        else rest.push(part);
    }
    return { classes, gender, sport: rest.join(' ').trim() || null };
}

/** Every row of UHSAA's calendar page, as the page states it, with its dates worked out. */
export function parseUhsaaCalendar(html) {
    const heading = /UHSAA (20\d\d)-(\d\d) Calendar/.exec(html);
    if (!heading) return { schoolYear: null, rows: [] };
    const firstYear = Number(heading[1]);
    const rows = [];
    const pattern = /<tr>\s*<td class="event-date"><strong>([\s\S]*?)<\/strong><\/td>\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/g;
    for (const [, dateHtml, body] of String(html).matchAll(pattern)) {
        const meta = /<span class=\\?"meta-inline\\?">([\s\S]*?)<\/span>/.exec(body);
        const site = /<i>([\s\S]*?)<\/i>/.exec(body);
        let rest = body;
        if (meta) rest = rest.replace(meta[0], ' ');
        if (site) rest = rest.replace(site[0], ' ');
        const dateText = plain(dateHtml);
        rows.push({
            dateText,
            ...(parseCalendarDates(dateText, firstYear) ?? { date: null, endDate: null }),
            ...parseCalendarMeta(meta ? plain(meta[1]) : ''),
            what: plain(rest),
            site: site ? plain(site[1]).replace(/^@\s*/, '') || null : null,
        });
    }
    return { schoolYear: `${firstYear}-${heading[2]}`, rows };
}

/**
 * UHSAA's names for a sport on its calendar page, as the calendar's own. A sport the Basin's
 * schools do not enter is left out (swimming, lacrosse, drill are entered by none or are not
 * known here: see the feature doc).
 */
const CALENDAR_SPORTS = Object.freeze({
    Basketball: 'basketball',
    Wrestling: 'wrestling',
    Baseball: 'baseball',
    Softball: 'softball',
    Soccer: 'soccer',
    Volleyball: 'volleyball',
    Golf: 'golf',
    Tennis: 'tennis',
    'Track & Field': 'track and field',
    Football: 'football',
    'Cross Country': 'cross country',
});

const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The sports uhsaa.org/teams lists school by school; for any other, every school may enter. */
const TEAM_PAGE_SPORTS = Object.freeze(['baseball', 'basketball', 'football', 'golf', 'soccer', 'softball', 'tennis', 'volleyball']);

/**
 * The UHSAA classes the Basin's schools play a sport in, from `uhsaaTeams` in the sources
 * file (a school can be in another class for one sport: Duchesne plays 1A football).
 */
export function basinClasses(uhsaaTeams, sport, gender) {
    const name = gender ? `${gender} ${sport}` : sport;
    const everySchool = !TEAM_PAGE_SPORTS.includes(sport);
    return [...new Set(Object.values(uhsaaTeams.schools ?? {})
        .filter((school) => everySchool || name in (school.teams ?? {}))
        .map((school) => school.classIn?.[sport] ?? school.class))].sort();
}

/**
 * From the calendar page's rows: the state events a Basin school can reach (its class, its
 * sport), and for each sport and class the first day a contest is allowed and the day the
 * season ends. `classesOf(sport, gender)` says which classes the Basin's schools play in.
 */
export function uhsaaCalendarEvents(parsed, { classesOf, retrieved, year, basinPlaces = BASIN_TEAMS }) {
    const events = [];
    const seasons = [];
    const here = (site) => basinPlaces.some((word) => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(site));
    for (const row of parsed.rows) {
        const sport = CALENDAR_SPORTS[row.sport];
        if (!sport || !row.date || !row.classes) continue;
        const genders = row.gender ? [row.gender] : [null];
        for (const gender of genders) {
            const ours = row.classes.filter((cls) => classesOf(sport, gender).includes(cls));
            if (!ours.length) continue;
            if (/^First Contest Allowed$/i.test(row.what) || /Season End Date/i.test(row.what) && !/Sub-Varsity/i.test(row.what)) {
                seasons.push({
                    sport,
                    gender,
                    classes: ours,
                    what: /First Contest/i.test(row.what) ? 'first contest allowed' : 'season ends',
                    date: row.date,
                });
                continue;
            }
            if (!/State Championship|Divisional/i.test(row.what) || /Bracket Reveal|Entry Deadline/i.test(row.what)) continue;
            if (!row.date.startsWith(`${year}-`)) continue;
            const atHome = /^Home Sites$/i.test(row.site ?? '');
            const named = Boolean(row.site) && !atHome && !/^TBD$/i.test(row.site);
            events.push({
                id: `uhsaa-cal-${row.date}-${slug(`${ours.join(' ')} ${gender ?? ''} ${sport} ${row.what}`)}`,
                date: row.date,
                ...(row.endDate ? { endDate: row.endDate } : {}),
                time: null,
                kind: 'championship',
                sport,
                gender,
                level: 'varsity',
                title: `${ours.join(', ')} ${gender ? `${gender} ` : ''}${sport}: ${row.what}`,
                classes: ours,
                teams: [],
                home: null,
                venue: null,
                venueBasis: null,
                inBasin: null,
                // Outside the Basin only when UHSAA names a site and the site names no place of
                // ours. "Home Sites" is UHSAA's own wording: such a round may be here, and nobody
                // knows until the bracket.
                stated: {
                    ...(atHome || named ? { place: atHome ? 'Home Sites' : row.site } : {}),
                    ...(named && !here(row.site) ? { inBasin: false } : {}),
                },
                source: SOURCE_UHSAA_CALENDAR,
                sourceUrl: UHSAA_CALENDAR,
                retrieved,
                entered: 'script',
            });
        }
    }
    return { events: events.map(({ stated, ...event }) => (Object.keys(stated).length ? { ...event, stated } : event)), seasons };
}

/* ------------------------------------------------------------------ *
 * Reading an iCalendar feed: a community calendar, or a calendar link a school hands out
 * ------------------------------------------------------------------ */

/** A feed's text: `\,` and `\;` are themselves, `\n` is a line break. */
const icalText = (value) => String(value).replace(/\\([\\;,nN])/g, (whole, char) => (char === 'n' || char === 'N' ? '\n' : char));

/**
 * What a feed says, as lines of text: its markup and entities gone (one calendar service
 * writes "<br>" and "&#39;" into a title). Nothing left in a line is HTML.
 */
function feedLines(value) {
    return icalText(value ?? '').replace(/<br\s*\/?>/gi, '\n').split('\n')
        .map((part) => plain(plain(part)).replace(/[<>]/g, '').trim())
        .filter(Boolean);
}

/** `NAME;PARAM="a:b":value` cut at the first colon outside quotes. One pass over the line. */
function icalProperty(line) {
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
        const char = line[index];
        if (char === '"') quoted = !quoted;
        else if (char === ':' && !quoted) {
            const head = line.slice(0, index);
            const cut = head.indexOf(';');
            return { name: (cut < 0 ? head : head.slice(0, cut)).toUpperCase(), params: cut < 0 ? '' : head.slice(cut), value: line.slice(index + 1) };
        }
    }
    return null;
}

const dayBefore = (isoDate) => new Date(Date.parse(`${isoDate}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

/**
 * A feed's time as the Basin's day and clock: "20270108T200000" in America/Denver (its own
 * TZID, or for a time that names no zone the one zone its calendar declares), "…Z" in UTC, or
 * "20270617" for a whole day (`time: null`). A time in any other zone, or with none to go
 * by, is not read: null, never a guess.
 */
export function parseIcalWhen(value, params = '', calendarZone = null) {
    const text = String(value).trim();
    const whole = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
    if (whole) {
        const date = `${whole[1]}-${whole[2]}-${whole[3]}`;
        return isIsoDate(date) ? { date, time: null } : null;
    }
    const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(text);
    if (!match) return null;
    const [, year, month, day, hour, minute, , utc] = match;
    const date = `${year}-${month}-${day}`;
    if (!isIsoDate(date) || Number(hour) > 23 || Number(minute) > 59) return null;
    if (utc) {
        const instant = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)));
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
            timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
        }).formatToParts(instant).map((part) => [part.type, part.value]));
        return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
    }
    const zone = /;TZID=([^;:]+)/i.exec(params)?.[1] ?? calendarZone;
    if (zone !== TIME_ZONE) return null;
    return { date, time: `${hour}:${minute}` };
}

/**
 * Every event of a feed, as what it states: its id, title, place, the lines of its
 * description, and when. Folded lines are joined first; a property is read once.
 */
export function parseIcal(text) {
    const lines = String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    // The zone of a time that names none: the calendar's own, when it declares exactly one.
    const declared = [];
    const blocks = [];
    let current = null;
    let inZone = false;
    let nested = 0;
    for (const line of lines) {
        if (line === 'BEGIN:VEVENT') current = {};
        else if (line === 'END:VEVENT') {
            if (current) blocks.push(current);
            current = null;
            nested = 0;
        } else if (current) {
            // An alarm inside an event has a DESCRIPTION of its own: not the event's.
            if (line.startsWith('BEGIN:')) nested += 1;
            else if (line.startsWith('END:')) nested = Math.max(0, nested - 1);
            else if (!nested) {
                const property = icalProperty(line);
                if (property && !(property.name in current)) current[property.name] = property;
            }
        } else if (line === 'BEGIN:VTIMEZONE') inZone = true;
        else if (line === 'END:VTIMEZONE') inZone = false;
        else if (inZone && line.startsWith('TZID:')) declared.push(line.slice(5).trim());
        else if (line.startsWith('X-WR-TIMEZONE:')) declared.unshift(line.slice('X-WR-TIMEZONE:'.length).trim());
    }
    const zones = [...new Set(declared)];
    const calendarZone = zones.length === 1 ? zones[0] : null;
    return blocks.map((block) => {
        const start = block.DTSTART ? parseIcalWhen(block.DTSTART.value, block.DTSTART.params, calendarZone) : null;
        let end = block.DTEND ? parseIcalWhen(block.DTEND.value, block.DTEND.params, calendarZone) : null;
        // A whole-day event ends on the day after its last: the feed's DTEND is not included.
        if (start && end && start.time === null && end.time === null) end = { date: dayBefore(end.date), time: null };
        const link = block['X-TRUMBA-LINK']?.value.trim();
        return {
            uid: block.UID?.value.trim() || null,
            summary: feedLines(block.SUMMARY?.value).join(' '),
            location: feedLines(block.LOCATION?.value).join(', ') || null,
            description: feedLines(block.DESCRIPTION?.value),
            start,
            end,
            repeats: Boolean(block.RRULE || block.RDATE),
            link: /^https:\/\//.test(link ?? '') ? link : null,
        };
    });
}

/** Whether a title is written the way its calendar writes a home event, an away one, or neither. */
export function titleSide(title, { homeWhen, awayWhen }) {
    const home = homeWhen ? new RegExp(homeWhen, 'i').test(title) : false;
    const away = awayWhen ? new RegExp(awayWhen, 'i').test(title) : false;
    if (home === away) return null;
    return home ? 'home' : 'away';
}

/**
 * The events a source's `take` rules pick out of its feed, for one calendar year. A rule
 * names a title (`summary`, a pattern) and says what such an event is; nothing is taken that
 * no rule names, so a feed of every kind of community event yields its games and no bingo.
 *
 *   - `kind: "game"` with a `team` and an `opponent` pattern makes a game of two teams; when
 *     the feed names no opponent it is an event under the feed's own title.
 *   - `homeWhen` and `awayWhen` are how that calendar writes a home event and an away one
 *     ("w/" and "@"). The rule's `venue` is given only to a home event, and to every event of
 *     a rule with neither pattern (a club's "Home Game"). A title that reads as both, or as
 *     neither, is given no place.
 *   - `clock: false` is for a calendar that files every entry at the same hour: the day is
 *     kept, the time is not.
 *
 * An event a rule takes but this cannot date is handed back in `unread`.
 */
export function icalEvents(items, source, { retrieved, year }) {
    const events = [];
    const unread = [];
    for (const item of items) {
        const rule = (source.take ?? []).find((candidate) => new RegExp(candidate.summary, 'i').test(item.summary));
        if (!rule) continue;
        if (!item.start || !item.uid || item.repeats) {
            unread.push(item.summary);
            continue;
        }
        if (!item.start.date.startsWith(`${year}-`)) continue;
        const notation = Boolean(rule.homeWhen || rule.awayWhen);
        const side = notation ? titleSide(item.summary, rule) : 'home';
        const opponent = rule.kind === 'game' && rule.team && rule.opponent
            ? [item.summary, ...item.description].map((line) => new RegExp(rule.opponent, 'i').exec(line)?.[1]?.trim()).find(Boolean) ?? null
            : null;
        const isGame = Boolean(opponent);
        const home = isGame && side === 'home' ? rule.team : (isGame && side === 'away' ? opponent : null);
        events.push({
            id: `${source.id}-${slug(item.uid.replace(/\/+$/, '').split('/').pop())}`,
            date: item.start.date,
            ...(item.end && item.end.date > item.start.date ? { endDate: item.end.date } : {}),
            time: rule.clock === false ? null : item.start.time,
            kind: isGame ? 'game' : (rule.kind === 'game' ? 'event' : rule.kind),
            sport: rule.sport,
            gender: rule.gender ?? null,
            level: rule.level,
            ...(isGame ? {} : { title: item.summary }),
            teams: isGame ? [rule.team, opponent] : (rule.team ? [rule.team] : []),
            home: null,
            venue: null,
            venueBasis: null,
            inBasin: null,
            stated: {
                ...(home ? { home } : {}),
                ...(side === 'home' && rule.venue ? { venue: rule.venue } : {}),
                ...(item.location ? { place: item.location } : {}),
            },
            source: source.id,
            sourceUrl: item.link ?? source.url,
            retrieved,
            entered: 'script',
        });
    }
    return { events: events.map(({ stated, ...event }) => (Object.keys(stated).length ? { ...event, stated } : event)), unread };
}

/** Words of a school's name that many schools share: they do not tell two opponents apart. */
const COMMON_WORDS = Object.freeze(['north', 'south', 'east', 'west', 'valley', 'academy', 'high', 'school', 'county', 'mount', 'mountain', 'saint', 'lake', 'city', 'the']);

/**
 * Whether a calendar's title names this opponent, loosely: "Gunnison" for Gunnison Valley,
 * "Mt View" for Mountain View. One word of the name that tells it apart must begin, or be
 * begun by, a word of the title. A short name no rule would find ("St. Joe" for St. Joseph)
 * is listed in the source's `otherNames`.
 */
export function namesOpponent(title, opponent, otherNames = []) {
    const flat = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (otherNames.some((name) => ` ${flat(title)} `.includes(` ${flat(name)} `))) return true;
    const words = (text) => String(text).toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 3);
    const all = words(opponent);
    const telling = all.filter((word) => !COMMON_WORDS.includes(word));
    const wanted = telling.length ? telling : all;
    const inTitle = words(title);
    return wanted.some((word) => inTitle.some((other) => word.startsWith(other) || other.startsWith(word)));
}

/**
 * What a school's own calendar says about who is at home in games the calendar already
 * holds from another source (UHSAA's scoreboard states no home side). `source.says` names
 * the school's team, how its calendar titles each kind of game, and how it writes home and
 * away. For each such game of that team: the one entry of that day and kind, if its title
 * names the opponent and reads as home or as away, becomes a statement in the school's own
 * words. No entry, two entries, another opponent, or a title that reads both ways: silence,
 * with a note. Returns the statement (or null for silence) for every game it looked at, and
 * the school's entries on days the calendar has no such game.
 */
export function homeStatements(events, items, source, { retrieved }) {
    const { team, games, homeWhen, awayWhen, otherNames = {} } = source.says;
    const statements = new Map();
    const notes = [];
    const used = new Set();
    const dated = items.filter((item) => item.start);
    for (const event of events) {
        if (event.kind !== 'game' || event.entered !== 'script' || event.source === source.id || !(event.teams ?? []).includes(team)) continue;
        // A rule speaks for one level (varsity unless it says): a junior high game on the same
        // day as the varsity one is not what the varsity entry is about.
        const rule = games.find((game) => game.sport === event.sport && game.gender === event.gender && (game.level ?? 'varsity') === event.level);
        if (!rule) continue;
        statements.set(event.id, null);
        const entries = dated.filter((item) => item.start.date === event.date && new RegExp(rule.title, 'i').test(item.summary));
        const opponent = event.teams.find((name) => name !== team);
        const label = `${event.date} ${event.gender} ${event.sport} with ${opponent}`;
        if (!entries.length) {
            notes.push(`${label}: no entry that day`);
            continue;
        }
        entries.forEach((entry) => used.add(entry));
        if (entries.length > 1) {
            notes.push(`${label}: ${entries.length} entries that day, none taken`);
            continue;
        }
        const title = entries[0].summary;
        if (!namesOpponent(title, opponent, otherNames[opponent])) {
            notes.push(`${label}: "${title}" names another opponent`);
            continue;
        }
        const side = titleSide(title, { homeWhen, awayWhen });
        if (!side) {
            notes.push(`${label}: "${title}" reads as neither home nor away`);
            continue;
        }
        statements.set(event.id, { by: source.id, home: side === 'home' ? team : opponent, words: title, read: retrieved });
    }
    const unmatched = [];
    for (const rule of games) {
        for (const item of dated) {
            if (!used.has(item) && new RegExp(rule.title, 'i').test(item.summary) && !unmatched.some((seen) => seen.item === item)) unmatched.push({ item, rule });
        }
    }
    return { statements, notes, unmatched: unmatched.map(({ item }) => ({ date: item.start.date, title: item.summary })) };
}

/** Put one source's statements on the events it looked at, in place of its earlier ones. */
export function withHomeStatements(events, statements, sourceId, venues) {
    return events.map((event) => {
        if (!statements.has(event.id)) return event;
        const others = (event.homeSaid ?? []).filter((statement) => statement.by !== sourceId);
        const mine = statements.get(event.id);
        const homeSaid = mine ? [...others, mine] : others;
        const { homeSaid: dropped, ...rest } = event;
        return settle(homeSaid.length ? { ...rest, homeSaid } : rest, { venues });
    });
}

/* ------------------------------------------------------------------ *
 * Checks: the three files agree with each other and hold nothing unsourced
 * ------------------------------------------------------------------ */

const KINDS = ['game', 'meet', 'tournament', 'championship', 'rodeo', 'race', 'league season', 'event'];
// 'high school' is a school's team at a level its source does not state.
const LEVELS = ['varsity', 'junior varsity', 'sophomore', 'freshman', 'high school', 'junior high', 'youth', 'junior', 'adult', 'college', 'professional', 'open'];
const GENDERS = ['boys', 'girls', 'men', 'women', 'coed', null];
const BASIS = ['home team', 'stated', null];
const COVERAGE_STATES = ['listed', 'partly listed', 'not yet published', 'no source'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Social networks. Their terms forbid reading by a script, so no feed and no event a script
 * read may come from one. The pages where a club posts its dates are listed in the sources
 * file's `socialPages`, for a person with an account to read and enter by hand.
 */
export const SOCIAL_HOSTS = Object.freeze(['facebook.com', 'instagram.com', 'threads.net', 'x.com', 'twitter.com', 'tiktok.com', 'youtube.com']);

/** Whether an address is on a social network. Anything that is not an address is not. */
export function onSocialNetwork(url) {
    let host;
    try {
        host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return false;
    }
    return SOCIAL_HOSTS.some((known) => host === known || host.endsWith(`.${known}`));
}

/** Every fault in the calendar, as sentences. An empty list is a calendar that may ship. */
export function checkCalendar({ calendar, venues, sources, year }) {
    const faults = [];
    const say = (text) => faults.push(text);
    const venueIds = new Set();
    for (const venue of venues.venues ?? []) {
        const where = `venue ${venue.id}`;
        if (!venue.id || venueIds.has(venue.id)) say(`${where}: the id is missing or used twice`);
        venueIds.add(venue.id);
        if (!venue.name || !venue.town) say(`${where}: no name or town`);
        if (!Number.isFinite(venue.lat) || !Number.isFinite(venue.lon)) say(`${where}: no coordinates`);
        else if (venue.lat < 39.4 || venue.lat > 41.2 || venue.lon < -111.3 || venue.lon > -108.4) say(`${where}: ${venue.lat}, ${venue.lon} is not in or beside the Basin`);
        if (!venue.coordinateSource) say(`${where}: nothing says where its coordinates came from`);
        if (typeof venue.inBasin !== 'boolean') say(`${where}: inBasin is not yes or no`);
        if (!['indoor', 'outdoor', 'both'].includes(venue.setting)) say(`${where}: setting is not indoor, outdoor or both`);
    }
    const sourceIds = new Set();
    for (const source of sources.sources ?? []) {
        const where = `source ${source.id}`;
        if (!source.id || sourceIds.has(source.id)) say(`${where}: the id is missing or used twice`);
        sourceIds.add(source.id);
        if (!source.name || !source.url) say(`${where}: no name or address`);
        if (!source.terms) say(`${where}: nothing says what its terms allow`);
        if (!['script', 'hand', 'not used'].includes(source.use)) say(`${where}: use is not script, hand or not used`);
        if (!isIsoDate(source.checked)) say(`${where}: no date it was checked`);
        if (onSocialNetwork(source.feed) || (source.use === 'script' && onSocialNetwork(source.url))) say(`${where}: a script may not read a social network`);
        if (source.feed !== undefined) {
            if (!/^https:\/\//.test(source.feed)) say(`${where}: its feed is not an https address`);
            if (source.use !== 'script') say(`${where}: a feed, but not marked for a script`);
            if (!(source.take ?? []).length && !source.says) say(`${where}: a feed, with nothing said of what to take from it`);
        }
        if (source.says !== undefined) {
            const { team, games, homeWhen, awayWhen } = source.says;
            if (!team || !(games ?? []).length || !homeWhen || !awayWhen || games.some((game) => !game.sport || !game.gender || !game.title)) say(`${where}: says, without its team, its games, or how it writes home and away`);
            if (!source.feed) say(`${where}: says who is at home, with no feed to read it from`);
        }
        for (const rule of source.take ?? []) {
            if (!rule.summary || !rule.label || !rule.sport || !KINDS.includes(rule.kind) || !LEVELS.includes(rule.level)) say(`${where}: a take rule without its title, label, sport, kind or level`);
            if (rule.venue !== undefined && !venueIds.has(rule.venue)) say(`${where}: a take rule names venue "${rule.venue}", which is not in the venues file`);
        }
    }
    const pages = new Set();
    for (const page of sources.socialPages ?? []) {
        const where = `social page ${page.url}`;
        if (!page.organisation || !page.network) say(`${where}: no organisation or network`);
        if (!/^https:\/\//.test(page.url ?? '') || !onSocialNetwork(page.url)) say(`${where}: not an https address on a social network`);
        if (pages.has(page.url)) say(`${where}: listed twice`);
        pages.add(page.url);
        if (!isIsoDate(page.checked)) say(`${where}: no day it was found`);
    }
    if (calendar.timeZone !== TIME_ZONE) say(`calendar: timeZone is not ${TIME_ZONE}`);
    if (calendar.year !== year) say(`calendar: year is ${calendar.year}, not ${year}`);
    const ids = new Set();
    let last = null;
    for (const event of calendar.events ?? []) {
        const where = `event ${event.id} (${event.date})`;
        if (!event.id || ids.has(event.id)) say(`${where}: the id is missing or used twice`);
        ids.add(event.id);
        if (!isIsoDate(event.date)) say(`${where}: the date is not a day`);
        else if (!event.date.startsWith(`${year}-`) && !(event.endDate ?? '').startsWith(`${year}-`)) say(`${where}: not in ${year}`);
        if (event.endDate !== undefined && (!isIsoDate(event.endDate) || event.endDate <= event.date)) say(`${where}: the last day is not after the first`);
        if (event.time !== null && !TIME.test(event.time ?? '')) say(`${where}: the time is neither a clock time nor null`);
        if (!KINDS.includes(event.kind)) say(`${where}: kind "${event.kind}"`);
        if (!LEVELS.includes(event.level)) say(`${where}: level "${event.level}"`);
        if (!GENDERS.includes(event.gender ?? null)) say(`${where}: gender "${event.gender}"`);
        if (!event.sport) say(`${where}: no sport`);
        if (event.kind === 'game' && (event.teams ?? []).length !== 2) say(`${where}: a game without two teams`);
        if (event.kind !== 'game' && !event.title) say(`${where}: no title`);
        if (event.home !== null && event.home !== undefined && !(event.teams ?? []).includes(event.home)) say(`${where}: the home side is not one of its teams`);
        if (event.venue !== null && !venueIds.has(event.venue)) say(`${where}: venue "${event.venue}" is not in the venues file`);
        if (!BASIS.includes(event.venueBasis ?? null)) say(`${where}: venueBasis "${event.venueBasis}"`);
        if ((event.venue === null) !== ((event.venueBasis ?? null) === null)) say(`${where}: a venue and what it rests on go together`);
        if (![true, false, null].includes(event.inBasin)) say(`${where}: inBasin is not yes, no or null`);
        if (event.venue !== null && venueIds.has(event.venue)) {
            const venue = venues.venues.find((item) => item.id === event.venue);
            if (venue.inBasin !== event.inBasin) say(`${where}: inBasin disagrees with its venue`);
        }
        if (!sourceIds.has(event.source)) say(`${where}: source "${event.source}" is not in the sources file`);
        if (!/^https:\/\//.test(event.sourceUrl ?? '')) say(`${where}: no address for its source`);
        if (!isIsoDate(event.retrieved)) say(`${where}: no day it was read`);
        if (!['script', 'hand'].includes(event.entered)) say(`${where}: entered is not script or hand`);
        if (event.entered === 'hand' && !event.quote) say(`${where}: entered by hand without the source's own words`);
        if (event.entered === 'script' && onSocialNetwork(event.sourceUrl)) say(`${where}: read by a script from a social network`);
        // The organiser's own word for a date that may move. A person enters it; a page says so.
        if (event.tentative !== undefined && (event.tentative !== true || event.entered !== 'hand')) say(`${where}: tentative is true on an event a person entered, or left out`);
        if (event.keep) {
            const strange = Object.keys(event.keep).filter((field) => !KEEP_FIELDS.includes(field));
            if (strange.length) say(`${where}: keep may not hold ${strange.join(', ')}`);
            if (!event.keep.why) say(`${where}: a kept field without saying where it was read`);
            if (event.entered !== 'script') say(`${where}: keep is for events the script reads; write the field itself`);
            if (event.keep.home !== undefined && event.keep.home !== null && !(event.teams ?? []).includes(event.keep.home)) say(`${where}: the kept home side is not one of its teams`);
            if (event.keep.venue !== undefined && event.keep.venue !== null && !venueIds.has(event.keep.venue)) say(`${where}: the kept venue is not in the venues file`);
        }
        for (const statement of event.homeSaid ?? []) {
            if (!sourceIds.has(statement.by)) say(`${where}: a home side said by "${statement.by}", which is not in the sources file`);
            if (!(event.teams ?? []).includes(statement.home)) say(`${where}: a home side said to be "${statement.home}", which is not one of its teams`);
            if (!statement.words || !isIsoDate(statement.read)) say(`${where}: a home side said without the source's words or the day they were read`);
        }
        if (event.homeSaid && (event.entered !== 'script' || event.kind !== 'game' || !event.homeSaid.length)) say(`${where}: homeSaid is for games the script reads, and is never empty`);
        if (event.stated) {
            const strange = Object.keys(event.stated).filter((field) => !STATED_FIELDS.includes(field));
            if (strange.length) say(`${where}: stated may not hold ${strange.join(', ')}`);
            if (event.entered !== 'script') say(`${where}: stated is for events the script reads; write the field itself`);
            if (event.stated.venue !== undefined && !venueIds.has(event.stated.venue)) say(`${where}: the stated venue is not in the venues file`);
        }
        if (JSON.stringify(settle(event, { venues: venues.venues ?? [] })) !== JSON.stringify(event)) say(`${where}: its venue does not follow from its keep (run "tidy --write")`);
        if (last && eventOrder(last, event) > 0) say(`${where}: out of order`);
        last = event;
    }
    for (const [index, entry] of (calendar.coverage ?? []).entries()) {
        const where = `coverage ${index + 1} (${entry.what})`;
        if (!entry.what) say(`${where}: does not say what it covers`);
        if (!COVERAGE_STATES.includes(entry.state)) say(`${where}: state "${entry.state}"`);
        if (!isIsoDate(entry.checked)) say(`${where}: no day it was checked`);
        if (entry.source && !sourceIds.has(entry.source)) say(`${where}: source "${entry.source}" is not in the sources file`);
        if (entry.state === 'listed' && (!isIsoDate(entry.from) || !isIsoDate(entry.to) || !entry.source)) say(`${where}: listed, without its days or its source`);
    }
    if (!(calendar.coverage ?? []).length) say('calendar: nothing says what it covers, so an empty day could not be told from a day nobody looked at');
    return faults;
}

/* ------------------------------------------------------------------ *
 * Files and the network
 * ------------------------------------------------------------------ */

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const referenceFile = (root, name) => path.join(root, 'public', 'reference', name);

export async function readReference(root, year) {
    const read = async (name) => JSON.parse(await fsp.readFile(referenceFile(root, name), 'utf8'));
    return {
        calendar: await read(`sports-calendar-${year}.json`),
        venues: await read('sports-venues.json'),
        sources: await read('sports-sources.json'),
    };
}

/** The years that have a calendar file. */
export async function calendarYears(root) {
    const names = await fsp.readdir(path.join(root, 'public', 'reference'));
    return names.map((name) => /^sports-calendar-(\d{4})\.json$/.exec(name)?.[1]).filter(Boolean).map(Number).sort();
}

/** One event to a line, so a diff of the file shows one game to a line. */
export function calendarText(calendar) {
    const { events, coverage, seasons, ...head } = calendar;
    const lines = (list) => (list.length ? `[\n${list.map((item) => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]` : '[]');
    const top = JSON.stringify(head, null, 2).replace(/\n\}$/, '');
    return `${top},\n  "coverage": ${lines(coverage ?? [])},\n  "seasons": ${lines(seasons ?? [])},\n  "events": ${lines(events ?? [])}\n}\n`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One page, from the cache when it is fresh enough, else from the site. Never retries. */
async function page(url, { cacheDir, name, maxAgeMs, pauseMs, state }) {
    const file = cacheDir ? path.join(cacheDir, name) : null;
    if (file) {
        const stat = await fsp.stat(file).catch(() => null);
        if (stat && Date.now() - stat.mtimeMs < maxAgeMs) return { html: await fsp.readFile(file, 'utf8'), cached: true };
    }
    if (state.asked) await sleep(pauseMs);
    state.asked += 1;
    const response = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (response.status !== 200) throw new Error(`${url} answered ${response.status}: stopped, nothing written`);
    const html = await response.text();
    if (file) {
        await fsp.mkdir(cacheDir, { recursive: true });
        await fsp.writeFile(file, html);
    }
    return { html, cached: false };
}

export function parseArgs(argv) {
    const args = { command: argv[0], write: false, pause: 3, maxAgeHours: 20, sports: [] };
    for (let index = 1; index < argv.length; index += 1) {
        const flag = argv[index];
        const value = () => {
            index += 1;
            if (argv[index] === undefined) throw new Error(`${flag} needs a value`);
            return argv[index];
        };
        if (flag === '--write') args.write = true;
        else if (flag === '--from') args.from = value();
        else if (flag === '--to') args.to = value();
        else if (flag === '--year') args.year = Number(value());
        else if (flag === '--cache') args.cache = value();
        else if (flag === '--page') args.page = value();
        else if (flag === '--root') args.root = value();
        else if (flag === '--pause') args.pause = Number(value());
        else if (flag === '--max-age-hours') args.maxAgeHours = Number(value());
        else if (flag === '--sports') args.sports = value().split(',');
        else if (flag === '--source') args.source = value();
        else throw new Error(`Unknown option ${flag}`);
    }
    if (!['check', 'uhsaa', 'uhsaa-calendar', 'ical', 'homes', 'tidy'].includes(args.command)) throw new Error('Say check, tidy, uhsaa, uhsaa-calendar, ical or homes');
    if (['ical', 'homes'].includes(args.command) && !args.source) throw new Error(`${args.command} needs --source, the id of a source with a feed`);
    if (!Number.isFinite(args.pause) || args.pause < 1) throw new Error('--pause is at least 1 second');
    if (!Number.isFinite(args.maxAgeHours) || args.maxAgeHours < 0) throw new Error('--max-age-hours is a number of hours');
    if (args.command === 'uhsaa') {
        if (!args.from || !args.to) throw new Error('uhsaa needs --from and --to');
        if (!args.sports.length) throw new Error('uhsaa needs --sports (basketball, baseball, softball, soccer, volleyball, football, or a key such as boys-basketball)');
        daysBetween(args.from, args.to);
        if (args.from.slice(0, 4) !== args.to.slice(0, 4)) throw new Error('--from and --to are in one calendar year');
    }
    if (args.year !== undefined && !Number.isInteger(args.year)) throw new Error('--year is a year');
    if (args.command !== 'check') args.year ??= args.from ? Number(args.from.slice(0, 4)) : new Date().getFullYear();
    return args;
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
/** "Timpanogos at Uintah" once the home side is known; until then the two schools, "v". */
export function pairing(event) {
    if (event.title) return event.title;
    const [first, second] = event.teams;
    if (event.home === null || event.home === undefined) return `${first} v ${second}`;
    return `${event.home === first ? second : first} at ${event.home}`;
}

const line = (event) => `${event.date} ${event.time ?? '--:--'}  ${event.gender ?? ''} ${event.sport}: ${pairing(event)}`;

function report(result, out) {
    out(`${result.added.length} new, ${result.changed.length} changed, ${result.dropped.length} no longer listed`);
    for (const event of result.added) out(`  + ${line(event)}`);
    for (const { before, after } of result.changed) out(`  ~ ${line(before)}\n    → ${line(after)}`);
    for (const event of result.dropped) out(`  - ${line(event)}`);
}

/** Mark what was read in `coverage`, so an empty day in it means "none listed". */
function coverScoreboard(calendar, entries, { from, to, checked, games }) {
    const coverage = [...(calendar.coverage ?? [])];
    for (const entry of entries) {
        const what = `varsity ${entry.gender} ${entry.sport}`;
        const found = games.some((game) => game.key === entry.key);
        const index = coverage.findIndex((item) => item.source === SOURCE_SCOREBOARD && item.key === entry.key);
        const old = index >= 0 ? coverage[index] : null;
        // A note a person added to a listed entry stays; the note of "not yet published" is ours.
        const { note, ...kept } = old ?? {};
        const next = found
            ? { ...kept, ...(old?.state === 'listed' && note ? { note } : {}), key: entry.key, what, state: 'listed', source: SOURCE_SCOREBOARD, from: old?.state === 'listed' && old.from < from ? old.from : from, to: old?.state === 'listed' && old.to > to ? old.to : to, checked }
            : (old?.state === 'listed' ? { ...old, checked } : { key: entry.key, what, state: 'not yet published', source: SOURCE_SCOREBOARD, checked, note: `UHSAA's scoreboard listed no ${entry.sport} game for any school on the days read, ${from} to ${to}` });
        if (index >= 0) coverage[index] = next; else coverage.push(next);
    }
    return { ...calendar, coverage };
}

async function runUhsaa(args, root, out) {
    const { calendar, venues, sources } = await readReference(root, args.year);
    const entries = sportsNamed(args.sports);
    const days = daysBetween(args.from, args.to);
    const state = { asked: 0 };
    const retrieved = today();
    const fresh = [];
    const seen = [];
    const doubtful = [];
    let unread = 0;
    for (const entry of entries) {
        for (const day of days) {
            const { html } = await page(scoreboardUrl(entry, day), {
                cacheDir: args.cache, name: `uhsaa_${entry.key}_${day}.html`, maxAgeMs: args.maxAgeHours * 3600000, pauseMs: args.pause * 1000, state,
            });
            const parsed = parseScoreboard(html);
            if (!parsed.isScoreboard) throw new Error(`${scoreboardUrl(entry, day)} is not the scoreboard page any more: stopped, nothing written`);
            unread += parsed.unread.length;
            for (const game of parsed.games) {
                seen.push({ key: entry.key });
                // A page can carry a game of another day (a late start listed twice): keep the day asked for.
                if (game.date !== day) continue;
                for (const odd of strangers(game, entry, sources.uhsaaTeams ?? {})) {
                    doubtful.push(`${day} ${entry.key}: "${odd.team}" is listed in class ${odd.division ?? 'none'}, and ours plays in ${odd.expected}`);
                }
                const event = scoreboardEvent(game, entry, { retrieved });
                if (event) fresh.push(event);
            }
        }
    }
    const keys = new Set(entries.map((entry) => `${entry.gender} ${entry.sport}`));
    const result = mergeEvents(calendar, fresh, {
        source: SOURCE_SCOREBOARD,
        covers: (event) => keys.has(`${event.gender} ${event.sport}`) && event.date >= args.from && event.date <= args.to,
        venues: venues.venues,
    });
    out(`UHSAA scoreboard, ${args.from} to ${args.to}: ${days.length * entries.length} pages (${state.asked} asked of uhsaa.org), ${seen.length} games in the state, ${fresh.length} with a Basin school${unread ? `, ${unread} rows not read` : ''}`);
    report(result, out);
    if (unread) throw new Error(`${unread} rows of the scoreboard could not be read: the page has changed, nothing written`);
    if (doubtful.length) throw new Error(`${doubtful.join('\n')}\nA school with one of our names in another class: is it ours? Nothing written`);
    const next = coverScoreboard(result.calendar, entries, { from: args.from, to: args.to, checked: retrieved, games: seen });
    return { ...next, built: retrieved };
}

async function runUhsaaCalendar(args, root, out) {
    const { calendar, venues, sources } = await readReference(root, args.year);
    const html = args.page
        ? await fsp.readFile(args.page, 'utf8')
        : (await page(UHSAA_CALENDAR, { cacheDir: args.cache, name: 'uhsaa_calendar.html', maxAgeMs: args.maxAgeHours * 3600000, pauseMs: args.pause * 1000, state: { asked: 0 } })).html;
    const parsed = parseUhsaaCalendar(html);
    if (!parsed.rows.length) throw new Error('No rows read from UHSAA\'s calendar page: the page has changed, nothing written');
    const classesOf = (sport, gender) => basinClasses(sources.uhsaaTeams ?? {}, sport, gender);
    const retrieved = today();
    const basinPlaces = [...new Set([...BASIN_TEAMS, ...venues.venues.map((venue) => venue.town)])];
    const { events, seasons } = uhsaaCalendarEvents(parsed, { classesOf, retrieved, year: args.year, basinPlaces });
    const result = mergeEvents(calendar, events, { source: SOURCE_UHSAA_CALENDAR, covers: () => true, venues: venues.venues });
    out(`UHSAA calendar ${parsed.schoolYear}: ${parsed.rows.length} rows, ${events.length} state events in ${args.year} for the classes the Basin's schools play in, ${seasons.length} season dates`);
    report(result, out);
    return { ...result.calendar, seasons, seasonsSource: { source: SOURCE_UHSAA_CALENDAR, schoolYear: parsed.schoolYear, retrieved }, built: retrieved };
}

async function runIcal(args, root, out) {
    const { calendar, venues, sources } = await readReference(root, args.year);
    const source = (sources.sources ?? []).find((item) => item.id === args.source);
    if (!source || source.use !== 'script' || !/^https:\/\//.test(source.feed ?? '') || !(source.take ?? []).length) {
        throw new Error(`${args.source} is not a source the sources file marks for a script, with a feed and what to take from it`);
    }
    const items = parseIcal(await feedText(source, args));
    const retrieved = today();
    const { events, unread } = icalEvents(items, source, { retrieved, year: args.year });
    // A feed lists what is still to come: an event already past has left it, and stays here.
    const result = mergeEvents(calendar, events, { source: source.id, covers: (event) => event.date >= retrieved, venues: venues.venues });
    out(`${source.name}: ${items.length} events in the feed, ${events.length} taken for ${args.year}`);
    report(result, out);
    if (unread.length) throw new Error(`Could not date: ${unread.join('; ')}. Nothing written`);
    const coverage = [...(calendar.coverage ?? [])];
    const index = coverage.findIndex((item) => item.source === source.id && item.key === source.id);
    const entry = {
        ...(index >= 0 ? coverage[index] : {}),
        key: source.id,
        what: source.take.map((rule) => rule.label).join('; '),
        state: 'partly listed',
        source: source.id,
        checked: retrieved,
    };
    if (index >= 0) coverage[index] = entry; else coverage.push(entry);
    return { ...result.calendar, coverage, built: retrieved };
}

/** A source's feed as text: a saved copy, the cache, or one request. */
async function feedText(source, args) {
    const text = args.page
        ? await fsp.readFile(args.page, 'utf8')
        : (await page(source.feed, { cacheDir: args.cache, name: `${source.id}.ics`, maxAgeMs: args.maxAgeHours * 3600000, pauseMs: args.pause * 1000, state: { asked: 0 } })).html;
    if (!/^BEGIN:VCALENDAR/.test(text.trimStart())) throw new Error(`${source.feed} did not answer with a calendar: nothing written`);
    return text;
}

async function runHomes(args, root, out) {
    const { calendar, venues, sources } = await readReference(root, args.year);
    const source = (sources.sources ?? []).find((item) => item.id === args.source);
    if (!source || source.use !== 'script' || !/^https:\/\//.test(source.feed ?? '') || !source.says) {
        throw new Error(`${args.source} is not a source the sources file marks for a script, with a feed and how it says who is at home`);
    }
    const items = parseIcal(await feedText(source, args));
    const retrieved = today();
    const { statements, notes, unmatched } = homeStatements(calendar.events, items, source, { retrieved });
    const events = withHomeStatements(calendar.events, statements, source.id, venues.venues);
    const spoken = [...statements.values()].filter(Boolean);
    out(`${source.name}: ${statements.size} games of ${source.says.team} looked at, ${spoken.filter((statement) => statement.home === source.says.team).length} said to be at home, ${spoken.filter((statement) => statement.home !== source.says.team).length} away, ${statements.size - spoken.length} not said`);
    for (const note of notes) out(`  ? ${note}`);
    const split = events.filter((event) => statements.has(event.id) && new Set((event.homeSaid ?? []).map((statement) => statement.home)).size > 1);
    for (const event of split) out(`  ! ${event.date} ${event.gender} ${event.sport}: ${event.homeSaid.map((statement) => `${statement.by} says ${statement.home} ("${statement.words}")`).join('; ')}`);
    const inYear = unmatched.filter((entry) => entry.date.startsWith(`${args.year}-`));
    if (inYear.length) out(`  The school lists ${inYear.length} such entries on days the calendar has no game of that kind:`);
    for (const entry of inYear) out(`    ${entry.date} "${entry.title}"`);
    return { ...calendar, events, built: retrieved };
}

/** After an edit by hand: every game settled again from its `keep`, and the events in order. */
async function runTidy(args, root, out) {
    const { calendar, venues } = await readReference(root, args.year);
    const events = calendar.events.map((event) => settle(event, { venues: venues.venues })).sort(eventOrder);
    const moved = events.filter((event, index) => JSON.stringify(event) !== JSON.stringify(calendar.events[index])).length;
    out(`${events.length} events, ${moved} changed or moved`);
    return { ...calendar, events };
}

export async function main(argv, out = console.log) {
    const args = parseArgs(argv);
    const root = path.resolve(args.root ?? REPO);
    if (args.command === 'check') {
        // With no --year, every calendar file there is.
        const years = args.year ? [args.year] : await calendarYears(root);
        if (!years.length) throw new Error('No sports-calendar-<year>.json in public/reference');
        let total = 0;
        for (const year of years) {
            const faults = checkCalendar({ ...(await readReference(root, year)), year });
            for (const fault of faults) out(fault);
            out(faults.length ? `sports-calendar-${year}.json: ${faults.length} faults` : `sports-calendar-${year}.json: no faults`);
            total += faults.length;
        }
        return total ? 1 : 0;
    }
    const runs = { uhsaa: runUhsaa, 'uhsaa-calendar': runUhsaaCalendar, ical: runIcal, homes: runHomes, tidy: runTidy };
    const next = await runs[args.command](args, root, out);
    const faults = checkCalendar({ ...(await readReference(root, args.year)), calendar: next, year: args.year });
    for (const fault of faults) out(fault);
    if (faults.length) throw new Error(`The calendar it would write has ${faults.length} faults: nothing written`);
    if (!args.write) {
        out('Dry run: nothing written (--write to change the calendar)');
        return 0;
    }
    await fsp.writeFile(referenceFile(root, `sports-calendar-${args.year}.json`), calendarText(next));
    out(`Wrote public/reference/sports-calendar-${args.year}.json: ${next.events.length} events`);
    return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main(process.argv.slice(2)).then((code) => process.exit(code)).catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
