import fs from 'fs';
import {
    BASIN_TEAMS,
    KEEP_FIELDS,
    SCOREBOARD_SPORTS,
    SOCIAL_HOSTS,
    STATED_FIELDS,
    TIME_ZONE,
    basinClasses,
    calendarText,
    checkCalendar,
    daysBetween,
    decodeEntities,
    homeStatements,
    homeVenue,
    icalEvents,
    isIsoDate,
    mergeEvents,
    namesOpponent,
    onSocialNetwork,
    pairing,
    parseArgs,
    parseCalendarDates,
    parseCalendarMeta,
    parseIcal,
    parseIcalWhen,
    parseScoreboard,
    parseScoreboardWhen,
    parseUhsaaCalendar,
    scoreboardEvent,
    scoreboardUrl,
    settle,
    sportsNamed,
    strangers,
    titleSide,
    uhsaaCalendarEvents,
    withHomeStatements,
} from '../../scripts/sports-calendar.js';

// The calendar of games (docs/features/SPORTS-GAMES-CALENDAR.md): what scripts/sports-calendar.js
// reads from UHSAA's pages and from calendar feeds, how a game comes by a home side and a venue,
// and the three files in public/reference as they ship. The fixtures are rows of uhsaa.org and
// events of two calendar feeds as served on 30 Dec 2026.

const fixture = (name) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const referenceText = (name) => fs.readFileSync(new URL(`../../public/reference/${name}`, import.meta.url), 'utf8');

const SCOREBOARD = fixture('uhsaa_scoreboard_20261230.html');
const UHSAA_CALENDAR = fixture('uhsaa_calendar_20261230.html');
const CALENDAR = JSON.parse(referenceText('sports-calendar-2027.json'));
const VENUES = JSON.parse(referenceText('sports-venues.json'));
const SOURCES = JSON.parse(referenceText('sports-sources.json'));
const SCRIPT = fs.readFileSync(new URL('../../scripts/sports-calendar.js', import.meta.url), 'utf8');
// A calendar file ends its lines with CR LF. The fixtures are kept with plain line ends, so a
// diff of them is clean, and get the served ones back here.
const feed = (name) => fixture(name).replace(/\r?\n/g, '\r\n');
const VERNAL = feed('vernal_community_calendar_20261230.ics');
const DUCHESNE = feed('duchesne_high_calendar_20261230.ics');
const source = (id) => SOURCES.sources.find((item) => item.id === id);

const BOYS = SCOREBOARD_SPORTS.find((entry) => entry.key === 'boys-basketball');
const UINTAH_TIMPANOGOS = 'uhsaa-4976a352-6672-471f-a7a6-220bd59864ee';

/** A game as the script reads one from the scoreboard: no home side, no venue. */
function game(overrides = {}) {
    return {
        id: 'uhsaa-00000000-0000-0000-0000-000000000001',
        date: '2027-01-12',
        time: '19:00',
        kind: 'game',
        sport: 'basketball',
        gender: 'boys',
        level: 'varsity',
        teams: ['Provo', 'Uintah'],
        classes: ['4A', '4A'],
        home: null,
        venue: null,
        venueBasis: null,
        inBasin: null,
        source: 'uhsaa-scoreboard',
        sourceUrl: 'https://uhsaa.org/scores/?sid=1&sport=Basketball&season=Winter&date=1_12_2027',
        retrieved: '2026-12-30',
        entered: 'script',
        ...overrides,
    };
}

const settled = (event) => settle(event, { venues: VENUES.venues });

describe('days and addresses', () => {
    test('a day is a real calendar day, written YYYY-MM-DD', () => {
        expect(isIsoDate('2027-02-28')).toBe(true);
        expect(isIsoDate('2027-02-29')).toBe(false);
        expect(isIsoDate('2027-2-3')).toBe(false);
        expect(isIsoDate('1/5/2027')).toBe(false);
    });

    test('a span of days leaves out Sundays, when UHSAA schedules nothing', () => {
        // 3 January 2027 is a Sunday.
        expect(daysBetween('2027-01-01', '2027-01-05')).toEqual(['2027-01-01', '2027-01-02', '2027-01-04', '2027-01-05']);
        expect(daysBetween('2027-01-03', '2027-01-03')).toEqual([]);
        expect(daysBetween('2027-01-03', '2027-01-03', { skipSundays: false })).toEqual(['2027-01-03']);
        expect(daysBetween('2027-02-27', '2027-03-01')).toEqual(['2027-02-27', '2027-03-01']);
    });

    test('a span that runs backwards, or is not two days, is refused', () => {
        expect(() => daysBetween('2027-03-01', '2027-02-01')).toThrow('after');
        expect(() => daysBetween('2027-03-01', 'March 9')).toThrow('Not dates');
    });

    test("the scoreboard's address writes the day as UHSAA does", () => {
        expect(scoreboardUrl(BOYS, '2027-01-05')).toBe('https://uhsaa.org/scores/?sid=1&sport=Basketball&season=Winter&date=1_5_2027');
        const softball = SCOREBOARD_SPORTS.find((entry) => entry.key === 'softball');
        expect(scoreboardUrl(softball, '2027-04-13')).toBe('https://uhsaa.org/scores/?sid=2&sport=Softball&season=Spring&date=4_13_2027');
    });

    test('a sport by name is both its teams; a key is one; anything else is refused', () => {
        expect(sportsNamed(['basketball']).map((entry) => entry.key)).toEqual(['boys-basketball', 'girls-basketball']);
        expect(sportsNamed(['softball', 'boys-soccer']).map((entry) => entry.key)).toEqual(['softball', 'boys-soccer']);
        // 1A plays baseball in the fall, on a scoreboard of its own, asked for by its key.
        expect(sportsNamed(['baseball']).map((entry) => entry.key)).toEqual(['baseball']);
        expect(sportsNamed(['fall-baseball']).map((entry) => entry.key)).toEqual(['fall-baseball']);
        expect(() => sportsNamed(['lacrosse'])).toThrow('Not a scoreboard sport: lacrosse');
    });
});

describe("reading UHSAA's scoreboard", () => {
    test.each([
        ['1/5/2027 7:00 PM', { date: '2027-01-05', time: '19:00' }],
        ['12/29/2026 11:30 AM', { date: '2026-12-29', time: '11:30' }],
        ['1/9/2027 12:00 PM', { date: '2027-01-09', time: '12:00' }],
        ['1/9/2027 12:15 AM', { date: '2027-01-09', time: '00:15' }],
        ['1/8/2027 TBA', { date: '2027-01-08', time: null }],
        ['1/8/2027', { date: '2027-01-08', time: null }],
    ])('%s', (text, expected) => {
        expect(parseScoreboardWhen(text)).toEqual(expected);
    });

    test('a day that is not a day is not read', () => {
        expect(parseScoreboardWhen('2/30/2027 7:00 PM')).toBeNull();
        expect(parseScoreboardWhen('Tuesday 7:00 PM')).toBeNull();
        expect(parseScoreboardWhen('1/5/2027 13:00 PM')).toBeNull();
    });

    test('every row of the page is read: the two schools in its order, class, time, score', () => {
        const { games, unread, isScoreboard } = parseScoreboard(SCOREBOARD);
        expect(isScoreboard).toBe(true);
        expect(unread).toEqual([]);
        expect(games).toEqual([
            { contestId: '4976a352-6672-471f-a7a6-220bd59864ee', date: '2027-01-05', time: '19:00', teams: ['Uintah', 'Timpanogos'], divisions: ['4A', '4A'], scores: null },
            { contestId: 'fd1ec152-0ec7-4154-a4e0-50de382cd330', date: '2027-01-05', time: '19:00', teams: ['Hillcrest', 'Timpview'], divisions: ['5A', '5A'], scores: null },
            { contestId: '007d14ee-b47f-41a9-a2cf-f1012784bb91', date: '2027-01-08', time: null, teams: ['La Lumiere', 'Wasatch Academy'], divisions: [null, 'Independent'], scores: null },
            { contestId: '41245cce-8782-4309-b49d-f68151ec5ceb', date: '2026-12-29', time: '11:00', teams: ['Waterford', 'Cristo Rey St. Viator'], divisions: ['2A', '3A'], scores: [70, 15] },
            { contestId: '7a3a1612-57d0-4128-a068-a0739f7bd31b', date: '2026-12-29', time: '11:30', teams: ['Cornerstone Christian', 'Lone Peak'], divisions: [null, '6A'], scores: [74, 75] },
        ]);
    });

    test('a row it cannot read is handed back unread, never guessed at', () => {
        const noGame = SCOREBOARD.replace('contestid=4976a352-6672-471f-a7a6-220bd59864ee', 'contestid=');
        const first = parseScoreboard(noGame);
        expect(first.games).toHaveLength(4);
        expect(first.unread).toHaveLength(1);
        expect(first.unread[0]).toContain('Uintah');

        const noDay = parseScoreboard(SCOREBOARD.replace('1/5/2027 7:00 PM', 'Postponed'));
        expect(noDay.unread).toHaveLength(1);
    });

    test('a day with no games is an empty scoreboard, and another page is not a scoreboard', () => {
        const empty = '<main class="site-main uhsaa-scoreboard-page"><p>No games</p></main>';
        expect(parseScoreboard(empty)).toEqual({ games: [], unread: [], isScoreboard: true });
        expect(parseScoreboard('<html><title>Attention Required!</title></html>').isScoreboard).toBe(false);
    });

    test('entities in a name are text', () => {
        expect(decodeEntities('Utah School for the Deaf &amp; Blind')).toBe('Utah School for the Deaf & Blind');
        expect(decodeEntities('St. Joseph&#8217;s &#x41;&nbsp;&bogus;')).toBe('St. Joseph\u2019s A &bogus;');
    });
});

describe('from a scoreboard game to an event', () => {
    const { games } = parseScoreboard(SCOREBOARD);

    test('a game with a Basin school becomes an event that claims no home side and no place', () => {
        expect(scoreboardEvent(games[0], BOYS, { retrieved: '2026-12-30' })).toEqual({
            id: UINTAH_TIMPANOGOS,
            date: '2027-01-05',
            time: '19:00',
            kind: 'game',
            sport: 'basketball',
            gender: 'boys',
            level: 'varsity',
            teams: ['Uintah', 'Timpanogos'],
            classes: ['4A', '4A'],
            home: null,
            venue: null,
            venueBasis: null,
            inBasin: null,
            source: 'uhsaa-scoreboard',
            sourceUrl: 'https://uhsaa.org/scores/?sid=1&sport=Basketball&season=Winter&date=1_5_2027',
            retrieved: '2026-12-30',
            entered: 'script',
        });
    });

    test('a game with no Basin school is not ours', () => {
        expect(scoreboardEvent(games[1], BOYS, { retrieved: '2026-12-30' })).toBeNull();
    });

    test('a school with one of our names in another class is pointed out, not taken as ours', () => {
        expect(strangers(games[0], BOYS, SOURCES.uhsaaTeams)).toEqual([]);
        // Another state's "Union" comes with no class.
        const elsewhere = { ...games[0], teams: ['Union', 'Bingham'], divisions: [null, '6A'] };
        expect(strangers(elsewhere, BOYS, SOURCES.uhsaaTeams)).toEqual([{ team: 'Union', division: null, expected: '3A' }]);
        // Duchesne is a 2A school that plays 1A football.
        const football = SCOREBOARD_SPORTS.find((entry) => entry.key === 'football');
        const friday = { ...games[0], teams: ['Duchesne', 'Rich'], divisions: ['1A', '1A'] };
        expect(strangers(friday, football, SOURCES.uhsaaTeams)).toEqual([]);
        expect(strangers(friday, BOYS, SOURCES.uhsaaTeams)).toEqual([{ team: 'Duchesne', division: '1A', expected: '2A' }]);
    });

    test("Manila is followed with the five (John, 30 Dec 2026); Rangely is on none of UHSAA's pages", () => {
        expect(BASIN_TEAMS).toEqual(['Altamont', 'Duchesne', 'Manila', 'Tabiona', 'Uintah', 'Union']);
        expect(scoreboardEvent({ ...games[0], teams: ['Manila', 'Rich'] }, BOYS, { retrieved: '2026-12-30' })).not.toBeNull();
        expect(scoreboardEvent({ ...games[0], teams: ['Rangely', 'Rich'] }, BOYS, { retrieved: '2026-12-30' })).toBeNull();
    });
});

describe('where a game is played', () => {
    test("UHSAA's order of the two schools decides nothing: the home side stays unknown", () => {
        // UHSAA listed "Provo, Uintah" for both legs of the pair's home-and-home series.
        expect(settled(game())).toMatchObject({ home: null, venue: null, venueBasis: null, inBasin: null });
        expect(settled(game({ teams: ['Uintah', 'Provo'] }))).toMatchObject({ home: null, venue: null, inBasin: null });
    });

    test('two Basin schools are in the Basin whichever is at home, at a venue not yet known', () => {
        expect(settled(game({ teams: ['Union', 'Uintah'] }))).toMatchObject({ home: null, venue: null, venueBasis: null, inBasin: true });
    });

    test("a home side a person recorded gives the game that school's own venue", () => {
        const event = settled(game({ keep: { home: 'Uintah', why: "Uintah High's posted schedule, read 4 Jan 2027" } }));
        expect(event).toMatchObject({ home: 'Uintah', venue: 'uintah-high', venueBasis: 'home team', inBasin: true });
        expect(event.keep).toEqual({ home: 'Uintah', why: "Uintah High's posted schedule, read 4 Jan 2027" });
    });

    test('a recorded home side outside the Basin puts the game outside it, at no venue of ours', () => {
        expect(settled(game({ keep: { home: 'Provo', why: 'posted schedule' } }))).toMatchObject({ home: 'Provo', venue: null, venueBasis: null, inBasin: false });
    });

    test('a neutral site is the venue the person names, whoever is called the home side', () => {
        const event = settled(game({ teams: ['Union', 'Uintah'], keep: { home: 'Union', venue: 'western-park', why: 'tournament flyer' } }));
        expect(event).toMatchObject({ home: 'Union', venue: 'western-park', venueBasis: 'stated', inBasin: true });
    });

    test('a neutral site that is not in the venues file: no venue, and in the Basin only if the person says', () => {
        const elsewhere = settled(game({ keep: { home: 'Uintah', venue: null, inBasin: false, place: 'Sevier Valley Center, Richfield', why: 'bracket' } }));
        expect(elsewhere).toMatchObject({ home: 'Uintah', venue: null, venueBasis: null, inBasin: false, place: 'Sevier Valley Center, Richfield' });
        expect(settled(game({ keep: { home: 'Uintah', venue: null, why: 'bracket' } }))).toMatchObject({ venue: null, inBasin: null });
    });

    test('a Basin school with no venue on file for the sport is at home in the Basin, venue unknown', () => {
        const event = settled(game({ sport: 'baseball', keep: { home: 'Uintah', why: 'posted schedule' } }));
        expect(event).toMatchObject({ home: 'Uintah', venue: null, venueBasis: null, inBasin: true });
    });

    test('settling twice changes nothing, and taking the keep away takes the venue away', () => {
        const once = settled(game({ keep: { home: 'Uintah', note: 'moved from 12 Jan', why: 'posted schedule' } }));
        expect(once.note).toBe('moved from 12 Jan');
        expect(settled(once)).toEqual(once);
        const { keep, ...bare } = once;
        expect(keep.home).toBe('Uintah');
        expect(settled(bare)).toMatchObject({ home: null, venue: null, venueBasis: null, inBasin: null });
        expect(settled(bare)).not.toHaveProperty('note');
    });

    test('an event a person entered is left as written', () => {
        const rodeo = { id: 'x', kind: 'rodeo', entered: 'hand', venue: 'western-park', venueBasis: 'stated', inBasin: true };
        expect(settled(rodeo)).toBe(rodeo);
    });

    test('a feed that states the home side and the arena places the game from the start', () => {
        const oilers = { ...game(), sport: 'ice hockey', gender: null, level: 'junior', teams: ['Vernal Oilers', 'Park City Outliers'], classes: undefined, stated: { home: 'Vernal Oilers', venue: 'western-park', place: 'Western Park Ice Arena' } };
        expect(settled(oilers)).toMatchObject({ home: 'Vernal Oilers', venue: 'western-park', venueBasis: 'stated', inBasin: true, place: 'Western Park Ice Arena' });
        // What a person recorded still wins.
        const moved = settled({ ...oilers, keep: { venue: null, inBasin: false, place: 'Rock Springs', why: "the club's page" } });
        expect(moved).toMatchObject({ home: 'Vernal Oilers', venue: null, venueBasis: null, inBasin: false, place: 'Rock Springs' });
    });

    test('a state event is where its source says, and outside the Basin only if the source lets that be said', () => {
        const state = { id: 'y', date: '2027-02-06', kind: 'championship', entered: 'script', teams: [], home: null, venue: null, venueBasis: null, inBasin: null };
        expect(settled({ ...state, stated: { place: 'Sevier Valley Center - Richfield', inBasin: false } })).toMatchObject({ place: 'Sevier Valley Center - Richfield', inBasin: false, venue: null });
        expect(settled({ ...state, stated: { place: 'Home Sites' } })).toMatchObject({ place: 'Home Sites', inBasin: null });
        expect(settled(state)).not.toHaveProperty('place');
    });

    test('a school the calendar does not know is not called away: only a UHSAA game at another school is', () => {
        const juniorHigh = { ...game(), level: 'junior high', teams: ['Tabiona', 'Roosevelt'], classes: undefined };
        expect(settled({ ...juniorHigh, stated: { home: 'Roosevelt' } })).toMatchObject({ home: 'Roosevelt', venue: null, inBasin: null });
        expect(settled({ ...juniorHigh, teams: ['Tabiona', 'Duchesne'], stated: { home: 'Duchesne' } })).toMatchObject({ home: 'Duchesne', venue: 'duchesne-high', venueBasis: 'home team', inBasin: true });
        expect(settled({ ...juniorHigh, stated: { home: 'Tabiona', venue: 'tabiona-school' } })).toMatchObject({ home: 'Tabiona', venue: 'tabiona-school', venueBasis: 'stated', inBasin: true });
    });

    const said = (by, home, words) => ({ by, home, words, read: '2026-12-30' });

    test("what a school's own calendar says of the home side gives the game its venue", () => {
        const event = settled(game({ homeSaid: [said('uintah-high-calendar', 'Uintah', 'B & G Bball w/ Provo (UHS)')] }));
        expect(event).toMatchObject({ home: 'Uintah', venue: 'uintah-high', venueBasis: 'home team', inBasin: true });
        const away = settled(game({ homeSaid: [said('uintah-high-calendar', 'Provo', 'B & G Bball @ Provo (Provo)')] }));
        expect(away).toMatchObject({ home: 'Provo', venue: null, inBasin: false });
    });

    test('two calendars that agree are one answer; two that each name the other as host are none', () => {
        const pair = { teams: ['Altamont', 'Tabiona'], classes: ['1A', '1A'] };
        const agreed = settled(game({ ...pair, homeSaid: [said('altamont-high-calendar', 'Altamont', 'BBB vs Tabiona'), said('tabiona-school-calendar', 'Altamont', 'BBB - Tabiona @ Altamont')] }));
        expect(agreed).toMatchObject({ home: 'Altamont', venue: 'altamont-high', inBasin: true });
        const split = settled(game({ ...pair, homeSaid: [said('altamont-high-calendar', 'Altamont', 'BBB vs Tabiona'), said('tabiona-school-calendar', 'Tabiona', 'BBB - Altamont @ Tabiona')] }));
        // Still in the Basin, since both schools are: only the gym is not known.
        expect(split).toMatchObject({ home: null, venue: null, venueBasis: null, inBasin: true });
        expect(split.homeSaid).toHaveLength(2);
    });

    test('a person settles what the calendars leave open, and may say that nobody knows', () => {
        const homeSaid = [said('altamont-high-calendar', 'Tabiona', 'BBB @ Tabiona')];
        const pair = { teams: ['Altamont', 'Tabiona'], classes: ['1A', '1A'] };
        expect(settled(game({ ...pair, homeSaid })).home).toBe('Tabiona');
        expect(settled(game({ ...pair, homeSaid, keep: { home: null, why: "Tabiona's entry that day says the opposite" } }))).toMatchObject({ home: null, venue: null, inBasin: true });
        expect(settled(game({ ...pair, homeSaid, keep: { home: 'Altamont', why: 'the athletic director' } }))).toMatchObject({ home: 'Altamont', venue: 'altamont-high' });
    });

    test('each school has one home venue for basketball, and it is in the venues file', () => {
        for (const team of BASIN_TEAMS) {
            const venue = homeVenue(VENUES.venues, team, 'basketball', 'boys');
            expect(venue).not.toBeNull();
            expect(venue.inBasin).toBe(true);
            expect(homeVenue(VENUES.venues, team, 'basketball', 'girls')).toBe(venue);
        }
        expect(homeVenue(VENUES.venues, 'Provo', 'basketball', 'boys')).toBeNull();
        expect(homeVenue(VENUES.venues, 'Uintah', 'curling', 'boys')).toBeNull();
    });

    test('a pairing says "at" only once the home side is known', () => {
        expect(pairing(game())).toBe('Provo v Uintah');
        expect(pairing(settled(game({ keep: { home: 'Uintah', why: 'posted schedule' } })))).toBe('Provo at Uintah');
        expect(pairing(settled(game({ keep: { home: 'Provo', why: 'posted schedule' } })))).toBe('Uintah at Provo');
        expect(pairing({ title: '4A boys wrestling: State Championship', teams: [] })).toBe('4A boys wrestling: State Championship');
    });
});

describe('putting fresh events into the calendar', () => {
    const january = (event) => event.date >= '2027-01-01' && event.date <= '2027-01-31';
    const merge = (events, fresh) => mergeEvents({ year: 2027, events }, fresh, { source: 'uhsaa-scoreboard', covers: january, venues: VENUES.venues });
    const second = 'uhsaa-00000000-0000-0000-0000-000000000002';

    test('a game not seen before is added, in order of day and time', () => {
        const result = merge([game({ date: '2027-01-19' })], [game({ date: '2027-01-19' }), game({ id: second, date: '2027-01-05' })]);
        expect(result.added.map((event) => event.id)).toEqual([second]);
        expect(result.changed).toEqual([]);
        expect(result.dropped).toEqual([]);
        expect(result.calendar.events.map((event) => event.date)).toEqual(['2027-01-05', '2027-01-19']);
    });

    test('a game that moved keeps what a person recorded about it, and is reported', () => {
        const before = settled(game({ keep: { home: 'Uintah', why: 'posted schedule' } }));
        const result = merge([before], [game({ date: '2027-01-14', time: '17:15' })]);
        expect(result.changed).toHaveLength(1);
        expect(result.calendar.events[0]).toMatchObject({ date: '2027-01-14', time: '17:15', home: 'Uintah', venue: 'uintah-high', inBasin: true });
        expect(result.calendar.events[0].keep).toEqual({ home: 'Uintah', why: 'posted schedule' });
    });

    test('what a school said of the home side stays on a game that is read again', () => {
        const before = settled(game({ homeSaid: [{ by: 'uintah-high-calendar', home: 'Uintah', words: 'B & G Bball w/ Provo (UHS)', read: '2026-12-30' }] }));
        const result = merge([before], [game({ time: '17:15' })]);
        expect(result.calendar.events[0]).toMatchObject({ time: '17:15', home: 'Uintah', venue: 'uintah-high' });
        expect(result.calendar.events[0].homeSaid).toEqual(before.homeSaid);
    });

    test('a game no longer listed in the days read goes, and is reported', () => {
        const result = merge([game(), game({ id: second, date: '2027-01-20' })], [game()]);
        expect(result.dropped.map((event) => event.id)).toEqual([second]);
        expect(result.calendar.events).toHaveLength(1);
    });

    test('outside the days read, and for another source or a person, nothing changes', () => {
        const february = game({ id: second, date: '2027-02-05' });
        const rodeo = { id: 'dinosaur-roundup', date: '2027-01-15', time: null, kind: 'rodeo', sport: 'rodeo', source: 'a-rodeo', entered: 'hand' };
        const state = { id: 'uhsaa-cal-x', date: '2027-01-20', time: null, kind: 'championship', sport: 'wrestling', source: 'uhsaa-calendar', entered: 'script' };
        const result = merge([rodeo, state, february], []);
        expect(result.dropped).toEqual([]);
        expect(result.calendar.events).toEqual([rodeo, state, february]);
    });

    test('a game that left the days read for a day outside them is moved, not doubled', () => {
        const result = merge([game({ date: '2027-02-05' })], [game({ date: '2027-01-30' })]);
        expect(result.calendar.events).toHaveLength(1);
        expect(result.calendar.events[0].date).toBe('2027-01-30');
    });

    test("an event of another source under the same id stops the merge", () => {
        const taken = { ...game(), source: 'a-school', entered: 'hand' };
        expect(() => merge([taken], [game()])).toThrow('same id');
    });
});

describe("reading UHSAA's calendar page", () => {
    test.each([
        ['Feb 6', { date: '2027-02-06', endDate: null }],
        ['Feb 19 & Feb 20', { date: '2027-02-19', endDate: '2027-02-20' }],
        ['Mar 1 - Mar3', { date: '2027-03-01', endDate: '2027-03-03' }],
        ['May 13 - May 15', { date: '2027-05-13', endDate: '2027-05-15' }],
        ['Nov 16 - Jan 3', { date: '2026-11-16', endDate: '2027-01-03' }],
        ['Aug 14', { date: '2026-08-14', endDate: null }],
        ['Jun 28 - Jul 4 (2027)', { date: '2027-06-28', endDate: '2027-07-04' }],
    ])('%s in the 2026-27 year', (text, expected) => {
        expect(parseCalendarDates(text, 2026)).toEqual(expected);
    });

    test('a date it cannot read is no date', () => {
        expect(parseCalendarDates('TBD', 2026)).toBeNull();
        expect(parseCalendarDates('Feb 30', 2026)).toBeNull();
    });

    test('the classes, the gender and the sport of a row', () => {
        expect(parseCalendarMeta('2A, 3A, 4A | Boys | Wrestling')).toEqual({ classes: ['2A', '3A', '4A'], gender: 'boys', sport: 'Wrestling' });
        expect(parseCalendarMeta('1A, 2A, 3A, 4A, 5A, 6A | Track & Field')).toEqual({ classes: ['1A', '2A', '3A', '4A', '5A', '6A'], gender: null, sport: 'Track & Field' });
        expect(parseCalendarMeta('All Class | Girls | Golf')).toEqual({ classes: ['1A', '2A', '3A', '4A', '5A', '6A'], gender: 'girls', sport: 'Golf' });
        expect(parseCalendarMeta('Unified Track')).toEqual({ classes: null, gender: null, sport: 'Unified Track' });
    });

    test('every row of the page, with the year the page leaves out', () => {
        const parsed = parseUhsaaCalendar(UHSAA_CALENDAR);
        expect(parsed.schoolYear).toBe('2026-27');
        expect(parsed.rows).toHaveLength(17);
        expect(parsed.rows[0]).toEqual({
            dateText: 'Feb 6', date: '2027-02-06', endDate: null, classes: ['1A'], gender: 'boys', sport: 'Wrestling',
            what: 'State Championship', site: 'Sevier Valley Center - Richfield',
        });
        expect(parsed.rows[5]).toMatchObject({ date: '2027-03-01', endDate: '2027-03-03', classes: ['4A'], gender: 'girls', sport: 'Basketball' });
        expect(parsed.rows[6]).toMatchObject({ date: '2027-03-08', sport: 'Baseball', gender: null, what: 'First Contest Allowed', site: null });
        expect(parseUhsaaCalendar('<html>no calendar here</html>')).toEqual({ schoolYear: null, rows: [] });
    });

    const classesOf = (sport, gender) => basinClasses(SOURCES.uhsaaTeams, sport, gender);
    const read = () => uhsaaCalendarEvents(parseUhsaaCalendar(UHSAA_CALENDAR), { classesOf, retrieved: '2026-12-30', year: 2027 });

    test("the classes the Basin's schools play each sport in", () => {
        expect(classesOf('basketball', 'boys')).toEqual(['1A', '2A', '3A', '4A']);
        expect(classesOf('tennis', 'boys')).toEqual(['3A', '4A']);
        expect(classesOf('volleyball', 'boys')).toEqual(['3A']);
        expect(classesOf('golf', 'boys')).toEqual(['1A', '2A', '3A', '4A']);
        // Duchesne plays 1A football and Altamont eight-player.
        expect(classesOf('football', null)).toEqual(['1A', '3A', '4A', '8-Player']);
        expect(classesOf('lacrosse', 'girls')).toEqual(['1A', '2A', '3A', '4A']);
        // A sport UHSAA does not list school by school: every school may enter.
        expect(classesOf('wrestling', 'girls')).toEqual(['1A', '2A', '3A', '4A']);
    });

    test('state events in those classes, with the site as UHSAA names it', () => {
        const events = read().events.map(settled);
        expect(events.map((event) => [event.date, event.endDate ?? null, event.title, event.place ?? null])).toEqual([
            ['2027-02-06', null, '1A boys wrestling: State Championship', 'Sevier Valley Center - Richfield'],
            ['2027-02-17', '2027-02-18', '4A boys wrestling: State Championship', 'UCCU Center - Utah Valley University'],
            ['2027-02-19', null, '3A boys basketball: State Championships First Round', 'Home Sites'],
            ['2027-02-25', '2027-02-27', '3A girls basketball: State Championship', 'Sevier Valley Center - Richfield'],
            ['2027-03-01', '2027-03-03', '4A girls basketball: State Championship', 'UCCU Center - Utah Valley University'],
            ['2027-05-17', '2027-05-20', '4A baseball: State Championship Bracket Play', null],
            ['2027-05-20', '2027-05-22', '1A, 2A, 3A, 4A track and field: State Championships', null],
            ['2027-05-12', '2027-05-13', '3A girls golf: State Championship', 'Carbon CC - Helper'],
        ]);
        for (const event of events) {
            expect(event).toMatchObject({ kind: 'championship', level: 'varsity', time: null, teams: [], venue: null, venueBasis: null, source: 'uhsaa-calendar', entered: 'script' });
        }
    });

    test('a state event is outside the Basin only when its site is named and is not here', () => {
        const byTitle = Object.fromEntries(read().events.map(settled).map((event) => [event.title, event.inBasin]));
        expect(byTitle['1A boys wrestling: State Championship']).toBe(false);
        // A first round at "Home Sites" may be in Roosevelt; no site, or "TBD", is not known.
        expect(byTitle['3A boys basketball: State Championships First Round']).toBeNull();
        expect(byTitle['4A baseball: State Championship Bracket Play']).toBeNull();
        expect(byTitle['1A, 2A, 3A, 4A track and field: State Championships']).toBeNull();

        const here = UHSAA_CALENDAR.replace('Sevier Valley Center - Richfield', 'Division A: Uintah HS / Division B: Jordan HS');
        const moved = settled(uhsaaCalendarEvents(parseUhsaaCalendar(here), { classesOf, retrieved: '2026-12-30', year: 2027 }).events[0]);
        expect(moved.place).toBe('Division A: Uintah HS / Division B: Jordan HS');
        expect(moved.inBasin).toBeNull();
    });

    test('season dates for those classes; a bracket reveal, a moratorium and a sub-varsity date are left out', () => {
        const { seasons, events } = read();
        expect(seasons).toEqual([
            { sport: 'basketball', gender: 'boys', classes: ['3A'], what: 'season ends', date: '2027-02-13' },
            { sport: 'baseball', gender: null, classes: ['2A', '3A', '4A'], what: 'first contest allowed', date: '2027-03-08' },
        ]);
        expect(events.some((event) => /Reveal|MORATORIUM|Sub-Varsity/i.test(event.title))).toBe(false);
    });

    test('a sport no Basin school is known to enter, and another calendar year, are left out', () => {
        const { events } = read();
        expect(events.some((event) => /swimming|cheer|lacrosse/i.test(event.title))).toBe(false);
        const none = uhsaaCalendarEvents(parseUhsaaCalendar(UHSAA_CALENDAR), { classesOf, retrieved: '2026-12-30', year: 2026 });
        expect(none.events).toEqual([]);
    });
});

describe('reading a calendar feed', () => {
    test.each([
        ['20270108T200000', ';TZID=America/Denver', null, { date: '2027-01-08', time: '20:00' }],
        ['20270109T030000Z', '', null, { date: '2027-01-08', time: '20:00' }],
        // Summer time: six hours behind UTC, not seven.
        ['20270618T013000Z', '', null, { date: '2027-06-17', time: '19:30' }],
        ['20270617', ';VALUE=DATE', null, { date: '2027-06-17', time: null }],
        // A time that names no zone is in the one zone its calendar declares.
        ['20270105T190000', '', 'America/Denver', { date: '2027-01-05', time: '19:00' }],
    ])('%s%s', (value, params, zone, expected) => {
        expect(parseIcalWhen(value, params, zone)).toEqual(expected);
    });

    test('a time in another zone, with no zone to go by, or on no real day is not read', () => {
        expect(parseIcalWhen('20270108T200000', ';TZID=America/New_York')).toBeNull();
        expect(parseIcalWhen('20270108T200000', '', null)).toBeNull();
        expect(parseIcalWhen('20270108T200000', '', 'America/Chicago')).toBeNull();
        expect(parseIcalWhen('20270230T200000', ';TZID=America/Denver')).toBeNull();
        expect(parseIcalWhen('8 January', '')).toBeNull();
    });

    test('every event of a feed as it states it: folded lines joined, markup and entities gone', () => {
        const items = parseIcal(VERNAL);
        expect(items.map((item) => item.summary)).toEqual(['Family Bingo', 'Vernal Oilers Home Game', 'Bull Riders Challenge', 'Vernal Oilers Last Home Game', "Vernal's Dinosaur Roundup Rodeo"]);
        expect(items[1]).toEqual({
            uid: 'http://uid.trumba.com/event/214355055',
            summary: 'Vernal Oilers Home Game',
            location: 'Western Park Ice Arena',
            description: ['Link: https://www.vernaloilers.com/', 'Against Park City Outliers'],
            start: { date: '2027-01-08', time: '20:00' },
            end: { date: '2027-01-08', time: '22:30' },
            repeats: false,
            link: 'https://www.thisisvernal.com/?trumbaEmbed=view%3Devent%26eventid%3D214355055',
        });
        // "<br>" between the lines of an address is a break, never markup in the text.
        expect(items[2].location).toBe('302 East 200 South, Vernal, UT 84078');
        for (const item of items) expect(JSON.stringify(item)).not.toMatch(/<|&#|&amp;/);
    });

    test("a school's feed: times that name no zone are the calendar's, and a whole-day event ends on its last day", () => {
        const items = parseIcal(DUCHESNE);
        expect(items.map((item) => [item.summary, item.start.date, item.start.time, item.end.date])).toEqual([
            ['Girls BB w/ Gunnison Valley', '2027-01-05', '19:00', '2027-01-05'],
            ['Boys BB @ Gunnison', '2027-01-06', '19:00', '2027-01-06'],
            ['Girls Wrestling w/ Union', '2027-01-06', null, '2027-01-06'],
            ['Boys Wrestling @ Western Park', '2027-01-08', null, '2027-01-09'],
            ['Boys BB w/ Tabiona', '2027-01-09', '18:00', '2027-01-09'],
            ['Girls BB @ Draper APA', '2027-01-09', null, '2027-01-09'],
            ['Boys Wrestling @ Home', '2027-01-26', null, '2027-01-26'],
            ['Cheer @ Farmington', '2027-01-08', null, '2027-01-08'],
            ['State Drill @ UVU', '2027-01-28', null, '2027-01-29'],
        ]);
        expect(items[0].location).toBe('Duchesne High School');
    });

    const tiny = (lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR', ''].join('\r\n');

    test("an alarm's text is not the event's, a repeat is flagged, and a time with no zone anywhere is not read", () => {
        const [item] = parseIcal(tiny([
            'BEGIN:VEVENT', 'UID:one@example', 'SUMMARY:Open gym', 'DTSTART:20270108T200000', 'RRULE:FREQ=WEEKLY',
            'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:This is an event reminder', 'END:VALARM',
            'DESCRIPTION:Bring shoes', 'END:VEVENT',
        ]));
        expect(item.description).toEqual(['Bring shoes']);
        expect(item.repeats).toBe(true);
        expect(item.start).toBeNull();
    });

    test('a property is cut at the first colon outside quotes', () => {
        const [item] = parseIcal(tiny([
            'BEGIN:VEVENT', 'UID:two@example', 'SUMMARY;X-NOTE="a:b":Vernal Oilers Home Game', 'DTSTART;TZID=America/Denver:20270108T200000', 'END:VEVENT',
        ]));
        expect(item.summary).toBe('Vernal Oilers Home Game');
    });
});

describe('taking events from a feed', () => {
    const community = source('vernal-community-calendar');
    const taken = (text, from = community, year = 2027) => icalEvents(parseIcal(text), from, { retrieved: '2026-12-30', year });

    test('only what a rule names is taken: the games and the rodeo, not the bingo', () => {
        const { events, unread } = taken(VERNAL);
        expect(unread).toEqual([]);
        expect(events.map((event) => [event.date, event.time, event.kind, event.title ?? event.teams.join(' v ')])).toEqual([
            ['2027-01-08', '20:00', 'game', 'Vernal Oilers v Park City Outliers'],
            ['2027-01-15', '19:00', 'rodeo', 'Bull Riders Challenge'],
            ['2027-03-12', '20:00', 'game', 'Vernal Oilers v Casper Warbirds'],
            ['2027-06-17', '19:30', 'rodeo', "Vernal's Dinosaur Roundup Rodeo"],
        ]);
    });

    test('a home game is a game of two teams at the arena the feed names', () => {
        const [game] = taken(VERNAL).events;
        expect(game).toEqual({
            id: 'vernal-community-calendar-214355055',
            date: '2027-01-08',
            time: '20:00',
            kind: 'game',
            sport: 'ice hockey',
            gender: null,
            level: 'junior',
            teams: ['Vernal Oilers', 'Park City Outliers'],
            home: null,
            venue: null,
            venueBasis: null,
            inBasin: null,
            stated: { home: 'Vernal Oilers', venue: 'western-park', place: 'Western Park Ice Arena' },
            source: 'vernal-community-calendar',
            sourceUrl: 'https://www.thisisvernal.com/?trumbaEmbed=view%3Devent%26eventid%3D214355055',
            retrieved: '2026-12-30',
            entered: 'script',
        });
        expect(settled(game)).toMatchObject({ home: 'Vernal Oilers', venue: 'western-park', venueBasis: 'stated', inBasin: true, place: 'Western Park Ice Arena' });
        expect(pairing(settled(game))).toBe('Park City Outliers at Vernal Oilers');
    });

    test('a home game with no opponent named is an event under the feed\'s title, not half a game', () => {
        // The feed folds its long lines: join them before taking the opponent out.
        const [event] = taken(VERNAL.replace(/\r\n[ \t]/g, '').replace('Against Park City Outliers', '')).events;
        expect(event).toMatchObject({ kind: 'event', title: 'Vernal Oilers Home Game', teams: ['Vernal Oilers'] });
        expect(event.stated).toEqual({ venue: 'western-park', place: 'Western Park Ice Arena' });
    });

    test('another year is not taken, and an entry that repeats or has no day is handed back', () => {
        expect(taken(VERNAL, community, 2026).events).toEqual([]);
        const repeating = VERNAL.replace('SUMMARY:Bull Riders Challenge', 'RRULE:FREQ=DAILY\r\nSUMMARY:Bull Riders Challenge');
        expect(taken(repeating).unread).toEqual(['Bull Riders Challenge']);
        expect(taken(repeating).events).toHaveLength(3);
    });

    test("a school's meets: its own venue when the title reads as home, none when it reads as away", () => {
        const events = taken(DUCHESNE, source('duchesne-high-calendar')).events.filter((event) => event.sport === 'wrestling');
        expect(events.map((event) => [event.date, event.endDate ?? null, event.title, event.stated ?? null])).toEqual([
            ['2027-01-06', null, 'Girls Wrestling w/ Union', { venue: 'duchesne-high' }],
            ['2027-01-08', '2027-01-09', 'Boys Wrestling @ Western Park', { place: 'Western Park Arena, Vernal Utah' }],
            ['2027-01-26', null, 'Boys Wrestling @ Home', { venue: 'duchesne-high', place: 'Duchesne High School' }],
        ]);
        for (const event of events) expect(event).toMatchObject({ kind: 'meet', sport: 'wrestling', level: 'high school', teams: ['Duchesne'], time: null });
        // Away is not "outside the Basin": the meet at Western Park is in Vernal, and nothing here says so.
        expect(settled(events[1])).toMatchObject({ venue: null, inBasin: null, place: 'Western Park Arena, Vernal Utah' });
        expect(settled(events[0])).toMatchObject({ venue: 'duchesne-high', venueBasis: 'stated', inBasin: true });
    });

    test("drill and cheer are a school's own entries too: its words, its days, and no place the title does not give", () => {
        const events = taken(DUCHESNE, source('duchesne-high-calendar')).events.filter((event) => event.sport !== 'wrestling');
        expect(events.map((event) => [event.date, event.endDate ?? null, event.sport, event.title, event.stated ?? null])).toEqual([
            ['2027-01-08', null, 'cheer', 'Cheer @ Farmington', null],
            ['2027-01-28', '2027-01-29', 'drill team', 'State Drill @ UVU', { place: 'Utah Vly Univ, Orem, UT 84058, USA' }],
        ]);
        for (const event of events) expect(event).toMatchObject({ kind: 'meet', level: 'high school', teams: ['Duchesne'], gender: null, time: null });
        // The school's "@" says away, and away is "not known", never "outside the Basin".
        for (const event of events) expect(settled(event)).toMatchObject({ venue: null, inBasin: null });
    });

    test('a calendar that files every entry at one hour keeps the day and not the time', () => {
        const altamont = source('altamont-high-calendar');
        const feed = ['BEGIN:VCALENDAR', 'BEGIN:VTIMEZONE', 'TZID:America/Denver', 'END:VTIMEZONE',
            'BEGIN:VEVENT', 'UID:a1', 'SUMMARY:BWR- vs Carbon and Union @ AHS', 'DTSTART:20270106T080000', 'DTEND:20270106T090000', 'END:VEVENT',
            'BEGIN:VEVENT', 'UID:a2', 'SUMMARY:GWR @ Duchesne', 'DTSTART:20270120T080000', 'DTEND:20270120T090000', 'END:VEVENT',
            'END:VCALENDAR', ''].join('\r\n');
        const { events } = taken(feed, altamont);
        expect(events.map((event) => [event.time, event.title, event.stated ?? null])).toEqual([
            [null, 'BWR- vs Carbon and Union @ AHS', { venue: 'altamont-high' }],
            [null, 'GWR @ Duchesne', null],
        ]);
    });

    test("Tabiona's junior high games: the other school as Tabiona writes it, at home on 'vs.' and away on '@'", () => {
        const tabiona = source('tabiona-school-calendar');
        const feed = ['BEGIN:VCALENDAR', 'X-WR-TIMEZONE:America/Denver',
            'BEGIN:VEVENT', 'UID:t1@google.com', 'SUMMARY:Jr High Girls BB vs. UMS', 'DTSTART;VALUE=DATE:20270104', 'DTEND;VALUE=DATE:20270105', 'END:VEVENT',
            'BEGIN:VEVENT', 'UID:t2@google.com', 'SUMMARY:Jr High Boys BB @ Duchesne', 'DTSTART;VALUE=DATE:20270111', 'DTEND;VALUE=DATE:20270112', 'END:VEVENT',
            'BEGIN:VEVENT', 'UID:t3@google.com', 'SUMMARY:Jr High Boys BB - Boys vs. Dads', 'DTSTART;VALUE=DATE:20270218', 'DTEND;VALUE=DATE:20270219', 'END:VEVENT',
            'BEGIN:VEVENT', 'UID:t4@google.com', 'SUMMARY:GBB - Wayne @ Tabiona', 'DTSTART;VALUE=DATE:20270105', 'DTEND;VALUE=DATE:20270106', 'END:VEVENT',
            'END:VCALENDAR', ''].join('\r\n');
        const { events } = taken(feed, tabiona);
        expect(events.map((event) => [event.date, event.gender, event.teams, event.stated])).toEqual([
            ['2027-01-04', 'girls', ['Tabiona', 'UMS'], { home: 'Tabiona', venue: 'tabiona-school' }],
            ['2027-01-11', 'boys', ['Tabiona', 'Duchesne'], { home: 'Duchesne' }],
        ]);
        for (const event of events) expect(event).toMatchObject({ kind: 'game', level: 'junior high', sport: 'basketball' });
        expect(events.every((event) => !('endDate' in event))).toBe(true);
    });
});

describe("what a school's calendar says of the home side", () => {
    test.each([
        ['B & G Bball w/ Timpanogos (UHS)', 'uintah-high-calendar', 'home'],
        ['B Bball @ Union (Roosevelt)', 'uintah-high-calendar', 'away'],
        ['B & G Bball 1st Round (TBA)', 'uintah-high-calendar', null],
        ['Boys Basketball vs. Uintah', 'union-high-calendar', 'home'],
        ['Girls Basketball vs Carbon', 'union-high-calendar', 'home'],
        ['Girls Basketball @ Cyprus', 'union-high-calendar', 'away'],
        ['Girls BB w/ Gunnison Valley', 'duchesne-high-calendar', 'home'],
        ['Boys Wrestling @ Home', 'duchesne-high-calendar', 'home'],
        ['Boys BB @ Gunnison', 'duchesne-high-calendar', 'away'],
        ['BBB vs Rich 1, 2:30, 5:30', 'altamont-high-calendar', 'home'],
        ['BWR- vs Carbon and Union @ AHS', 'altamont-high-calendar', 'home'],
        ['BBB @Wendover 12, 1:30, 5:30', 'altamont-high-calendar', 'away'],
        ['GBB - Wayne @ Tabiona', 'tabiona-school-calendar', 'home'],
        ['BBB - Tabiona @ Duchesne', 'tabiona-school-calendar', 'away'],
        ['Tabiona in Manila', 'manila-boys-basketball-calendar', 'home'],
        ['Manila @ Tintic', 'manila-boys-basketball-calendar', 'away'],
        ['First Round @ Homesites', 'manila-boys-basketball-calendar', null],
    ])('"%s" on %s', (title, id, side) => {
        expect(titleSide(title, source(id).says)).toBe(side);
    });

    test('a title that reads as both, or as neither, is neither', () => {
        expect(titleSide('Boys BB w/ Tabiona @ Tabiona', { homeWhen: '\\bw/', awayWhen: '@' })).toBeNull();
        expect(titleSide('Boys BB', { homeWhen: '\\bw/', awayWhen: '@' })).toBeNull();
    });

    test.each([
        ['Boys BB @ Gunnison', 'Gunnison Valley', [], true],
        ['B & G Bball w/ Mt View (UHS)', 'Mountain View', [], true],
        ['B Bball @ Summit (Bluffdale)', 'Summit Academy', [], true],
        ['Girls BB @ Draper APA', 'Draper APA', [], true],
        ['Girls BB @ North Summit', 'North Sevier', [], false],
        ['GBB vs St. Joe 4:00, 5:30', 'St. Joseph', [], false],
        ['GBB vs St. Joe 4:00, 5:30', 'St. Joseph', ['St. Joe', 'St Joe'], true],
        ['BBB vs St Joe- 1:00, 2:30, 5:30', 'St. Joseph', ['St. Joe', 'St Joe'], true],
    ])('"%s" names %s (other names %j): %s', (title, opponent, otherNames, expected) => {
        expect(namesOpponent(title, opponent, otherNames)).toBe(expected);
    });

    const duchesne = source('duchesne-high-calendar');
    const uhsaa = (id, date, gender, teams) => game({ id: `uhsaa-00000000-0000-0000-0000-00000000000${id}`, date, gender, teams, classes: ['2A', '2A'] });
    const calendar = [
        uhsaa(1, '2027-01-05', 'girls', ['Duchesne', 'Gunnison Valley']),
        uhsaa(2, '2027-01-06', 'boys', ['Gunnison Valley', 'Duchesne']),
        uhsaa(3, '2027-01-09', 'boys', ['Duchesne', 'Tabiona']),
        uhsaa(4, '2027-01-23', 'girls', ['Draper APA', 'Duchesne']),
        uhsaa(5, '2027-01-09', 'girls', ['North Sevier', 'Duchesne']),
        uhsaa(6, '2027-01-05', 'girls', ['Uintah', 'Timpanogos']),
    ];
    const heard = () => homeStatements(calendar, parseIcal(DUCHESNE), duchesne, { retrieved: '2026-12-30' });

    test("each game of the school gets the school's own words, or silence with the reason", () => {
        const { statements, notes } = heard();
        expect([...statements.entries()].map(([id, statement]) => [id.slice(-1), statement?.home ?? null, statement?.words ?? null])).toEqual([
            ['1', 'Duchesne', 'Girls BB w/ Gunnison Valley'],
            ['2', 'Gunnison Valley', 'Boys BB @ Gunnison'],
            ['3', 'Duchesne', 'Boys BB w/ Tabiona'],
            ['4', null, null],
            ['5', null, null],
        ]);
        expect(statements.get(calendar[0].id)).toEqual({ by: 'duchesne-high-calendar', home: 'Duchesne', words: 'Girls BB w/ Gunnison Valley', read: '2026-12-30' });
        expect(notes).toEqual([
            '2027-01-23 girls basketball with Draper APA: no entry that day',
            '2027-01-09 girls basketball with North Sevier: "Girls BB @ Draper APA" names another opponent',
        ]);
    });

    test('a game of another school is not looked at, and an entry no game answers to is reported', () => {
        const { statements, unmatched } = heard();
        expect(statements.has(calendar[5].id)).toBe(false);
        // The 9 January entry was matched to a game and refused, so it is not listed again here.
        expect(unmatched).toEqual([]);
        const fewer = homeStatements(calendar.slice(0, 3), parseIcal(DUCHESNE), duchesne, { retrieved: '2026-12-30' });
        expect(fewer.unmatched).toEqual([{ date: '2027-01-09', title: 'Girls BB @ Draper APA' }]);
    });

    test("a junior high game on the same day is not what the school's varsity entry is about", () => {
        const juniorHigh = { ...calendar[2], id: 'tabiona-school-calendar-x', level: 'junior high', source: 'tabiona-school-calendar', classes: undefined };
        const { statements } = homeStatements([juniorHigh], parseIcal(DUCHESNE), duchesne, { retrieved: '2026-12-30' });
        expect(statements.size).toBe(0);
    });

    test('two entries for one game on one day are not chosen between', () => {
        const twice = DUCHESNE.replace('SUMMARY:Boys BB @ Gunnison', 'SUMMARY:Girls BB @ Gunnison Valley').replace('DTSTART:20270106T190000', 'DTSTART:20270105T170000');
        const { statements, notes } = homeStatements(calendar.slice(0, 1), parseIcal(twice), duchesne, { retrieved: '2026-12-30' });
        expect(statements.get(calendar[0].id)).toBeNull();
        expect(notes).toEqual(['2027-01-05 girls basketball with Gunnison Valley: 2 entries that day, none taken']);
    });

    test('the statements go on the games, replace the same source\'s earlier ones, and settle the venue', () => {
        const { statements } = heard();
        const first = withHomeStatements(calendar, statements, 'duchesne-high-calendar', VENUES.venues);
        expect(first[0]).toMatchObject({ home: 'Duchesne', venue: 'duchesne-high', venueBasis: 'home team', inBasin: true });
        expect(first[1]).toMatchObject({ home: 'Gunnison Valley', venue: null, inBasin: false });
        expect(first[3]).not.toHaveProperty('homeSaid');
        expect(first[5]).toBe(calendar[5]);

        // Read again later: one statement each, not two; and a game the school no longer lists loses its.
        const later = new Map(statements);
        later.set(calendar[0].id, null);
        const second = withHomeStatements(first, later, 'duchesne-high-calendar', VENUES.venues);
        expect(second[1].homeSaid).toHaveLength(1);
        expect(second[0]).not.toHaveProperty('homeSaid');
        expect(second[0]).toMatchObject({ home: null, venue: null, inBasin: null });
    });

    test('a second school that says the opposite leaves the game with both statements and no home side', () => {
        const { statements } = heard();
        const first = withHomeStatements(calendar, statements, 'duchesne-high-calendar', VENUES.venues);
        const tabionaSays = new Map([[calendar[2].id, { by: 'tabiona-school-calendar', home: 'Tabiona', words: 'BBB - Duchesne @ Tabiona', read: '2026-12-30' }]]);
        const both = withHomeStatements(first, tabionaSays, 'tabiona-school-calendar', VENUES.venues);
        expect(both[2].homeSaid.map((statement) => statement.by)).toEqual(['duchesne-high-calendar', 'tabiona-school-calendar']);
        expect(both[2]).toMatchObject({ home: null, venue: null, inBasin: true });
    });
});

describe('the checks', () => {
    const base = () => ({
        calendar: {
            year: 2027,
            timeZone: TIME_ZONE,
            coverage: [{ key: 'boys-basketball', what: 'varsity boys basketball', state: 'listed', source: 'uhsaa-scoreboard', from: '2027-01-01', to: '2027-03-06', checked: '2026-12-30' }],
            events: [game()],
        },
        venues: VENUES,
        sources: SOURCES,
        year: 2027,
    });
    const faultsWith = (change) => {
        const files = base();
        change(files);
        return checkCalendar(files);
    };

    test('a sound calendar has no faults', () => {
        expect(checkCalendar(base())).toEqual([]);
    });

    test.each([
        ['an event of another year', (files) => { files.calendar.events[0].date = '2026-12-30'; }, 'not in 2027'],
        ['a time that is not a clock time', (files) => { files.calendar.events[0].time = '7:00 PM'; }, 'neither a clock time nor null'],
        ['a game with one team', (files) => { files.calendar.events[0].teams = ['Uintah']; }, 'without two teams'],
        ['a source the sources file does not hold', (files) => { files.calendar.events[0].source = 'somewhere'; }, 'is not in the sources file'],
        ['an event with no address for its source', (files) => { delete files.calendar.events[0].sourceUrl; }, 'no address for its source'],
        ['an event with no day it was read', (files) => { delete files.calendar.events[0].retrieved; }, 'no day it was read'],
        ['a venue typed in without a keep', (files) => { Object.assign(files.calendar.events[0], { home: 'Uintah', venue: 'uintah-high', venueBasis: 'home team', inBasin: true }); }, 'does not follow from its keep'],
        ['a keep with no word on where it was read', (files) => { files.calendar.events[0] = settled(game({ keep: { home: 'Uintah' } })); }, 'without saying where it was read'],
        ['a keep that changes the time', (files) => { files.calendar.events[0] = settled(game({ keep: { time: '18:00', why: 'x' } })); }, 'keep may not hold time'],
        ['a kept home side that is not playing', (files) => { files.calendar.events[0].keep = { home: 'Union', why: 'x' }; }, 'kept home side is not one of its teams'],
        ['a kept venue that does not exist', (files) => { files.calendar.events[0].keep = { venue: 'the-moon', why: 'x' }; }, 'kept venue is not in the venues file'],
        ['a home side said by a source the sources file does not hold', (files) => { files.calendar.events[0] = settled(game({ homeSaid: [{ by: 'a-rumour', home: 'Uintah', words: 'w/ Provo', read: '2026-12-30' }] })); }, 'is not in the sources file'],
        ['a home side said without the words', (files) => { files.calendar.events[0] = settled(game({ homeSaid: [{ by: 'uintah-high-calendar', home: 'Uintah', read: '2026-12-30' }] })); }, "without the source's words"],
        ['a home side said to be a school that is not playing', (files) => { files.calendar.events[0].homeSaid = [{ by: 'uintah-high-calendar', home: 'Union', words: 'x', read: '2026-12-30' }]; }, 'which is not one of its teams'],
        ['a stated venue that does not exist', (files) => { files.calendar.events[0].stated = { venue: 'the-moon' }; }, 'stated venue is not in the venues file'],
        ['stated holding what a source cannot state', (files) => { files.calendar.events[0].stated = { time: '18:00' }; }, 'stated may not hold time'],
        ['a feed on a source not marked for a script', (files) => { files.sources = { ...SOURCES, sources: SOURCES.sources.map((item) => (item.id === 'maxpreps' ? { ...item, feed: 'https://www.maxpreps.com/feed.ics' } : item)) }; }, 'a feed, but not marked for a script'],
        ['a take rule that names no such venue', (files) => { files.sources = { ...SOURCES, sources: SOURCES.sources.map((item) => (item.id === 'vernal-community-calendar' ? { ...item, take: [{ ...item.take[0], venue: 'the-moon' }] } : item)) }; }, 'which is not in the venues file'],
        ['a source that says who is at home without saying how', (files) => { files.sources = { ...SOURCES, sources: SOURCES.sources.map((item) => (item.id === 'uintah-high-calendar' ? { ...item, says: { team: 'Uintah', games: item.says.games } } : item)) }; }, 'how it writes home and away'],
        ['an event entered by hand without the words of its source', (files) => { Object.assign(files.calendar.events[0], { entered: 'hand' }); }, "without the source's own words"],
        ['events out of order', (files) => { files.calendar.events.push(game({ id: 'uhsaa-00000000-0000-0000-0000-000000000002', date: '2027-01-05' })); }, 'out of order'],
        ['the same event twice', (files) => { files.calendar.events.push(game()); }, 'used twice'],
        ['a calendar that does not say what it covers', (files) => { files.calendar.coverage = []; }, 'nothing says what it covers'],
        ['coverage "listed" without its days', (files) => { delete files.calendar.coverage[0].to; }, 'without its days or its source'],
        ['a wrong time zone', (files) => { files.calendar.timeZone = 'UTC'; }, 'timeZone'],
        ['a venue outside the region', (files) => { files.venues = { venues: [{ ...VENUES.venues[0], lat: 40.76, lon: -111.89 }] }; }, 'not in or beside the Basin'],
        ['a venue with nothing behind its coordinates', (files) => { files.venues = { venues: [{ ...VENUES.venues[0], coordinateSource: '' }] }; }, 'where its coordinates came from'],
        ['a source with no word on its terms', (files) => { files.sources = { ...SOURCES, sources: SOURCES.sources.map((source) => ({ ...source, terms: '' })) }; }, 'what its terms allow'],
        ['a feed on a social network', (files) => { files.sources = { ...SOURCES, sources: SOURCES.sources.map((item) => (item.id === 'vernal-community-calendar' ? { ...item, feed: 'https://www.facebook.com/events/ical/upcoming/' } : item)) }; }, 'a script may not read a social network'],
        ['an event a script read from a social network', (files) => { files.calendar.events[0].sourceUrl = 'https://m.facebook.com/events/1'; }, 'read by a script from a social network'],
        ['a social page that is somewhere else', (files) => { files.sources = { ...SOURCES, socialPages: [{ organisation: 'A club', network: 'Facebook', url: 'https://example.org/club', checked: '2026-12-30' }] }; }, 'not an https address on a social network'],
        ['a social page with no word on whose it is', (files) => { files.sources = { ...SOURCES, socialPages: [{ network: 'Facebook', url: 'https://www.facebook.com/aclub', checked: '2026-12-30' }] }; }, 'no organisation or network'],
        ['a social page listed twice', (files) => { const page = { organisation: 'A club', network: 'Facebook', url: 'https://www.facebook.com/aclub', checked: '2026-12-30' }; files.sources = { ...SOURCES, socialPages: [page, page] }; }, 'listed twice'],
        ['a date a script calls tentative', (files) => { files.calendar.events[0].tentative = true; }, 'tentative is true on an event a person entered'],
        ['tentative set to anything but true', (files) => { Object.assign(files.calendar.events[0], { entered: 'hand', quote: 'x', tentative: 'maybe' }); }, 'tentative is true on an event a person entered'],
    ])('%s is a fault', (name, change, message) => {
        expect(faultsWith(change).join('\n')).toContain(message);
    });

    test('an address is on a social network by its host, never by a word in its path', () => {
        expect(SOCIAL_HOSTS).toEqual(expect.arrayContaining(['facebook.com', 'instagram.com', 'x.com']));
        expect(onSocialNetwork('https://www.facebook.com/groups/aclub')).toBe(true);
        expect(onSocialNetwork('https://m.facebook.com/aclub')).toBe(true);
        expect(onSocialNetwork('https://x.com/aclub')).toBe(true);
        expect(onSocialNetwork('https://example.org/facebook.com')).toBe(false);
        expect(onSocialNetwork('https://notfacebook.com/aclub')).toBe(false);
        expect(onSocialNetwork('https://box.com/x.com')).toBe(false);
        expect(onSocialNetwork(undefined)).toBe(false);
        expect(onSocialNetwork('not an address')).toBe(false);
    });

    test('a date its organiser calls tentative may be marked so, by a person', () => {
        const files = base();
        Object.assign(files.calendar.events[0], { entered: 'hand', quote: 'Tentative Dates: Jan. 5th 2027', tentative: true });
        expect(checkCalendar(files)).toEqual([]);
    });

    test('what a person may fix on a game is its home side, its venue and a note: never its day or time', () => {
        expect(KEEP_FIELDS).toEqual(['home', 'venue', 'inBasin', 'place', 'note', 'why']);
        expect(STATED_FIELDS).toEqual(['home', 'venue', 'place', 'inBasin']);
    });
});

describe('the files as they ship', () => {
    test('the 2027 calendar, the venues and the sources have no faults', () => {
        expect(checkCalendar({ calendar: CALENDAR, venues: VENUES, sources: SOURCES, year: 2027 })).toEqual([]);
    });

    test('the calendar file is written one event to a line, as the script writes it', () => {
        expect(calendarText(CALENDAR)).toBe(referenceText('sports-calendar-2027.json'));
        expect(JSON.parse(calendarText(CALENDAR))).toEqual(CALENDAR);
    });

    test('nothing in the calendar comes from a source its publisher has not opened to us', () => {
        const closed = SOURCES.sources.filter((source) => source.use === 'not used').map((source) => source.id);
        expect(closed).toEqual(expect.arrayContaining(['maxpreps', 'deseret-news', 'arbiterlive', 'uintah-high-athletics-site', 'scca-utah-rallycross', 'colorado-activities-association', 'hockey-game-schedules', 'daggett-county']));
        expect(CALENDAR.events.filter((event) => closed.includes(event.source))).toEqual([]);
        const said = CALENDAR.events.flatMap((event) => event.homeSaid ?? []).map((statement) => statement.by);
        expect(said.filter((by) => closed.includes(by))).toEqual([]);
        for (const item of SOURCES.sources.filter((entry) => entry.use === 'not used')) expect(item.how).toBeTruthy();
    });

    test('no script reads a social network: the pages where clubs post are listed for a person', () => {
        expect(SOURCES.socialPages.length).toBeGreaterThan(50);
        expect(SOURCES.socialPagesAbout).toMatch(/NOT opened/);
        for (const page of SOURCES.socialPages) {
            expect({ url: page.url, social: onSocialNetwork(page.url) }).toEqual({ url: page.url, social: true });
            expect(Object.keys(page).sort()).toEqual(['checked', 'lookFor', 'network', 'organisation', 'town', 'url']);
        }
        // Nothing of theirs is in the calendar, and no source a script reads lives on one.
        expect(CALENDAR.events.filter((event) => onSocialNetwork(event.sourceUrl))).toEqual([]);
        expect(SOURCES.sources.filter((item) => onSocialNetwork(item.url) || onSocialNetwork(item.feed))).toEqual([]);
        expect(SOCIAL_HOSTS.filter((host) => SCRIPT.includes(`//${host}`) || SCRIPT.includes(`//www.${host}`))).toEqual([]);
    });

    test("an event a person entered is from a source a person reads, and a tentative date says so in the organiser's word", () => {
        const byHand = CALENDAR.events.filter((event) => event.entered === 'hand');
        expect(byHand.length).toBeGreaterThan(40);
        for (const event of byHand) expect({ id: event.id, use: source(event.source).use }).toEqual({ id: event.id, use: event.source === 'uintah-high-calendar' ? 'script' : 'hand' });
        const tentative = CALENDAR.events.filter((event) => event.tentative);
        expect(tentative.map((event) => event.id)).toEqual(['bonneville-off-road-racing-2027-dinosaur-dash']);
        for (const event of tentative) expect(event.quote).toMatch(/tentative/i);
    });

    test("drill and cheer are taken from the schools' own calendars, at home only where the school's words say so", () => {
        const events = CALENDAR.events.filter((event) => ['drill team', 'cheer'].includes(event.sport));
        expect(events.length).toBe(20);
        for (const event of events) expect(event).toMatchObject({ kind: 'meet', level: 'high school', entered: 'script' });
        const atHome = events.filter((event) => event.venue !== null);
        expect(atHome.map((event) => [event.title, event.venue])).toEqual([['Drill @ Region (Union)', 'union-high']]);
        // Union writes a region event's host in brackets: only its own name there is home.
        const union = source('union-high-calendar').take.find((rule) => rule.sport === 'drill team');
        expect(titleSide('Drill @ Region (Union)', union)).toBe('home');
        expect(titleSide('Drill @ Alta', union)).toBe('away');
        expect(titleSide('Cheer @ Region (Emery)', union)).toBe('away');
    });

    test('a feed is read only from a source marked for a script, which says what to take from it or how it names the home side', () => {
        const feeds = SOURCES.sources.filter((item) => item.feed);
        expect(feeds.map((item) => item.id)).toEqual(expect.arrayContaining(['uintah-high-calendar', 'tabiona-school-calendar', 'vernal-community-calendar']));
        for (const item of feeds) {
            expect(item.feed).toMatch(/^https:\/\//);
            expect(item.use).toBe('script');
            expect(Boolean(item.take?.length || item.says)).toBe(true);
        }
        // An event is taken by a script only from a source with rules for taking.
        const takers = new Set(SOURCES.sources.filter((item) => item.take?.length).map((item) => item.id));
        for (const event of CALENDAR.events.filter((item) => item.entered === 'script' && !item.source.startsWith('uhsaa-'))) expect(takers.has(event.source)).toBe(true);
    });

    test("every event's address is on its own source's site", () => {
        const hosts = Object.fromEntries(SOURCES.sources.map((source) => [source.id, [source.url, ...(source.alsoAt ?? [])].map((url) => new URL(url).hostname.replace(/^www\./, ''))]));
        for (const event of CALENDAR.events) {
            const host = new URL(event.sourceUrl).hostname.replace(/^www\./, '');
            expect({ id: event.id, ok: hosts[event.source].some((known) => host === known || host.endsWith(`.${known}`)) }).toEqual({ id: event.id, ok: true });
        }
    });

    test('the script asks no site but the ones the sources file marks for a script', () => {
        const asked = new Set([...SCRIPT.matchAll(/https?:\/\/([a-z0-9.-]+)/g)].map(([, host]) => host.replace(/^www\./, '')));
        const allowed = new Set(SOURCES.sources.filter((source) => source.use === 'script').map((source) => new URL(source.url).hostname.replace(/^www\./, '')));
        expect([...asked].filter((host) => !allowed.has(host))).toEqual([]);
    });

    test("the schools the script follows are the ones the sources file lists, as UHSAA names them", () => {
        expect(Object.keys(SOURCES.uhsaaTeams.schools).sort()).toEqual([...BASIN_TEAMS].sort());
        for (const venue of VENUES.venues) {
            for (const home of venue.homeOf ?? []) expect(BASIN_TEAMS).toContain(home.team);
        }
    });

    test('a game read from the scoreboard is a varsity game of a Basin school with no home side claimed for it', () => {
        const games = CALENDAR.events.filter((event) => event.source === 'uhsaa-scoreboard');
        expect(games.length).toBeGreaterThan(0);
        for (const event of games) {
            expect(event.id).toMatch(/^uhsaa-[0-9a-f-]{36}$/);
            expect(event).toMatchObject({ kind: 'game', level: 'varsity', entered: 'script' });
            expect(event.teams.some((team) => BASIN_TEAMS.includes(team))).toBe(true);
            expect(event).not.toHaveProperty('stated');
        }
    });

    test("a scoreboard game has a home side only from a school's own calendar, in its words, or from a person", () => {
        const games = CALENDAR.events.filter((event) => event.source === 'uhsaa-scoreboard');
        expect(games.filter((event) => event.home !== null).length).toBeGreaterThan(100);
        for (const event of games) {
            const said = [...new Set((event.homeSaid ?? []).map((statement) => statement.home))];
            if (event.keep?.home !== undefined) expect(event.home).toBe(event.keep.home);
            else expect({ id: event.id, home: event.home }).toEqual({ id: event.id, home: said.length === 1 ? said[0] : null });
            for (const statement of event.homeSaid ?? []) expect(source(statement.by).says.team).toBeTruthy();
        }
    });

    test('every venue is a place in the Basin with a position and a word on where the position came from', () => {
        expect(VENUES.venues.length).toBeGreaterThan(15);
        for (const venue of VENUES.venues) {
            expect(venue.inBasin).toBe(true);
            // The Basin as the calendar draws it: John added Manila, Dutch John, Rangely and Dinosaur on 30 Dec 2026.
            expect(['Uintah County', 'Duchesne County', 'Daggett County', 'Colorado end']).toContain(venue.area);
            expect(venue.coordinateSource).toMatch(/OpenStreetMap (node|way|relation) \d+|Utah State Board of Education|NCES Common Core of Data/);
        }
    });

    test('no event holds the name of a player or a coach: a game is two schools, a day and a time', () => {
        const allowed = new Set(['id', 'date', 'endDate', 'time', 'kind', 'sport', 'gender', 'level', 'title', 'teams', 'classes', 'home', 'venue', 'venueBasis', 'place', 'inBasin', 'note', 'stated', 'homeSaid', 'source', 'sourceUrl', 'retrieved', 'entered', 'quote', 'keep', 'tentative']);
        for (const event of CALENDAR.events) {
            expect(Object.keys(event).filter((field) => !allowed.has(field))).toEqual([]);
        }
    });
});

describe('the command line', () => {
    test('a read of the scoreboard needs its days and its sports', () => {
        expect(parseArgs(['uhsaa', '--from', '2027-01-01', '--to', '2027-03-06', '--sports', 'basketball'])).toMatchObject({
            command: 'uhsaa', from: '2027-01-01', to: '2027-03-06', sports: ['basketball'], year: 2027, write: false, pause: 3,
        });
        expect(() => parseArgs(['uhsaa', '--from', '2027-01-01'])).toThrow('--from and --to');
        expect(() => parseArgs(['uhsaa', '--from', '2027-01-01', '--to', '2027-03-06'])).toThrow('--sports');
        expect(() => parseArgs(['uhsaa', '--from', '2026-12-01', '--to', '2027-01-06', '--sports', 'basketball'])).toThrow('one calendar year');
    });

    test('nothing is written unless asked, and two requests are never closer than a second', () => {
        expect(parseArgs(['tidy', '--year', '2027']).write).toBe(false);
        expect(parseArgs(['tidy', '--year', '2027', '--write']).write).toBe(true);
        expect(() => parseArgs(['uhsaa', '--from', '2027-01-01', '--to', '2027-01-02', '--sports', 'basketball', '--pause', '0'])).toThrow('at least 1 second');
    });

    test('a feed is read by naming its source', () => {
        expect(parseArgs(['ical', '--source', 'vernal-community-calendar', '--year', '2027'])).toMatchObject({ command: 'ical', source: 'vernal-community-calendar', year: 2027, write: false });
        expect(parseArgs(['homes', '--source', 'uintah-high-calendar', '--year', '2027', '--write']).write).toBe(true);
        expect(() => parseArgs(['ical', '--year', '2027'])).toThrow('ical needs --source');
        expect(() => parseArgs(['homes'])).toThrow('homes needs --source');
    });

    test('check takes every year there is; an unknown command or option is refused', () => {
        expect(parseArgs(['check']).year).toBeUndefined();
        expect(parseArgs(['check', '--year', '2027']).year).toBe(2027);
        expect(() => parseArgs(['fetch-everything'])).toThrow('Say check');
        expect(() => parseArgs(['check', '--force'])).toThrow('Unknown option');
    });
});
