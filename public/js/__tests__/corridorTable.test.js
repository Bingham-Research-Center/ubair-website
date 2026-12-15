import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import {
    buildCorridorRows, CorridorTable, currentStatus, forecastStatus, KIND_ORDER, stretchStatus
} from '../roads/CorridorTable.js';
import { forecastColumns } from '../roads/HRRRForecastModel.js';
import {
    classifyUdotRoad, isMajorBasinPoint, isMajorBasinRoute, ROAD_KINDS, routeOf
} from '../../../server/roadConditionRules.js';
import { roadsLight } from '../../../server/statusLights.js';

// The corridor table under the /roads map (#482). Its rows were a fixed list with roads that do
// not exist ("US-45"), and "Now" was an average pavement temperature. Rows are now the major
// Basin routes UDOT reports on and the forecast file's own groups; "Now" is UDOT's report.
// The fixtures are what UDOT sent on the evening of 4 Dec 2026, US-191 closed through Indian
// Canyon, as the server passes them on (server/__tests__/corridorRoutes.test.js).

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fixture = (name) => JSON.parse(read(`../../../server/__tests__/fixtures/${name}`));

// The table's classic-script helpers, as the page loads them.
const context = vm.createContext({
    localStorage: { getItem: () => null },
    document: { body: { dataset: { pageType: 'roads' } } }
});
for (const name of ['UnitsSystem', 'utils']) vm.runInContext(read(`../roads/${name}.js`), context);
for (const name of ['unitsSystem', 'formatUDOTReportAge']) globalThis[name] = vm.runInContext(name, context);

const stretch = (road) => {
    const major = isMajorBasinRoute(road);
    return {
        ...road, source: 'UDOT', cached: false, major,
        udot: classifyUdotRoad(road.roadCondition, road.weatherCondition, road.restriction, { major }),
        majorRoute: major ? routeOf(road.name) : null
    };
};
const incident = (event) => ({
    ...event,
    majorRoute: isMajorBasinPoint(event.roadwayName, event.latitude, event.longitude) ? routeOf(event.roadwayName) : null
});
const roads = () => ({ status: 'available', segments: fixture('udot_roads_20261204.json').map(stretch) });
const events = (list = fixture('udot_events_20261204.json').map(incident)) => (
    { success: true, status: 'available', feedUnavailable: false, events: list });

// The 02Z run, read at 04:38Z: the moment "+1h" was 98 minutes in the past.
const NOW = Date.parse('2026-12-05T04:38:00Z');
const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);

function point(name, gust = 4) {
    return { name, lat: 40.2, lon: -110, forecasts: {
        temp_2m: HOURS.map(() => 8), wind_gust: HOURS.map(() => gust),
        visibility: HOURS.map(() => 20), precip_1hr: HOURS.map(() => 0), precip_type: HOURS.map(() => 'none')
    } };
}

function forecast() {
    return {
        init_time: '2026-12-05T02:00:00Z',
        forecast_hours: HOURS,
        valid_times: HOURS.map(hour => new Date(Date.parse('2026-12-05T02:00:00Z') + hour * 3600000).toISOString()),
        routes: {
            us40: { name: 'US-40 Corridor', waypoints: [point('Daniels Summit'), point('Vernal (Asphalt Ridge)')] },
            us191: { name: 'US-191 North-South', waypoints: [point('Indian Canyon Summit', 21)] },
            basin_roads: { name: 'Local Basin Roads', waypoints: [point('Altamont', 15)] }
        }
    };
}

const named = (rows, name) => rows.find(row => row.road.name === name);

beforeEach(() => { unitsSystem.isMetric = false; });
afterEach(() => jest.restoreAllMocks());

describe('the rows on 4 Dec', () => {
    it('are the major Basin routes UDOT reports on and the forecast\'s own groups, and no other road', () => {
        const rows = buildCorridorRows({ roads: roads(), events: events() }, forecast(), NOW);
        expect(rows.map(row => row.road.name)).toEqual(['US-40', 'US-191', 'Local Basin Roads']);
        expect(rows.map(row => row.stretches.length)).toEqual([4, 3, 0]);
    });

    it('"Now" is the worst of UDOT\'s reports on the route, in UDOT\'s word', () => {
        const rows = buildCorridorRows({ roads: roads(), events: null }, null, NOW);
        expect(named(rows, 'US-40').now).toEqual({ level: 'danger', text: 'Snow covered', description: 'US-40 Through Daniels Canyon' });
        expect(named(rows, 'US-191').now).toEqual(
            { level: 'danger', text: 'Road closed', description: 'US-191 Duchesne to Helper through Indian Canyon' });
    });

    it.each([
        ['dry', 'none', true, { level: 'clear', text: 'Dry' }],
        ['wet', 'none', true, { level: 'caution', text: 'Wet' }],
        ['slushy', 'none', true, { level: 'caution', text: 'Slushy' }],
        ['patchy snow', 'Traction devices required', false, { level: 'caution', text: 'Patchy snow' }],
        ['snow covered', 'none', true, { level: 'danger', text: 'Snow covered' }],
        ['snow covered', 'none', false, { level: 'caution', text: 'Snow covered' }],
        ['icy', 'none', false, { level: 'danger', text: 'Icy' }],
        ['snow covered', 'road closed', false, { level: 'danger', text: 'Road closed' }],
        ['', 'none', true, { level: 'unavailable', text: 'No data' }],
        ['not a word UDOT uses', 'none', true, { level: 'unavailable', text: 'No data' }],
    ])('a stretch reported "%s" (restriction %s, major %s)', (roadCondition, restriction, major, expected) => {
        const udot = classifyUdotRoad(roadCondition, '', restriction, { major });
        expect(stretchStatus({ name: 'A stretch', roadCondition, restriction, udot })).toMatchObject(expected);
    });

    it('a dry road is clear and an unreported one is "No data", whatever the thermometer says', () => {
        const dry = { name: 'Dry', roadCondition: 'dry', udot: classifyUdotRoad('dry', '', 'none') };
        const silent = { name: 'Silent', roadCondition: null, udot: classifyUdotRoad(null, null, null) };
        expect(currentStatus([dry], [], true)).toMatchObject({ level: 'clear', text: 'Dry' });
        expect(currentStatus([silent], [], true)).toMatchObject({ level: 'unavailable', text: 'No data' });
        expect(currentStatus([silent, dry], [], true)).toMatchObject({ level: 'clear', text: 'Dry' });
        expect(currentStatus([], [], true)).toEqual({ level: 'unavailable', text: 'No UDOT report' });
        expect(currentStatus([dry], [], false)).toEqual({ level: 'unavailable', text: 'No data' });
    });

    // On the evening of 4 Dec the US-191 row read "Snow covered" while the homepage tile read
    // "Icy spots: US-191 Indian Canyon": both red, the row took whichever UDOT listed first.
    it('names the stretch the homepage tile names when two stretches of a route are red', () => {
        const data = roads();
        const canyon = data.segments.findIndex(segment => /Indian Canyon/.test(segment.name));
        data.segments[canyon] = stretch({ ...data.segments[canyon], roadCondition: 'icy spots', restriction: 'none' });
        expect(data.segments.filter(segment => segment.majorRoute === 'US-191').map(segment => segment.udot.kind))
            .toEqual(['snow', 'snow-covered', 'ice']);

        const rows = buildCorridorRows({ roads: data, events: events([]) }, null, NOW);
        expect(named(rows, 'US-191').now).toEqual(
            { level: 'danger', text: 'Icy spots', description: 'US-191 Duchesne to Helper through Indian Canyon' });
        const tile = roadsLight({ roads: { status: 'ok', segments: data.segments, lastUpdated: null }, events: [], now: NOW });
        expect(tile.line).toBe('Icy spots: US-191 Indian Canyon');
    });

    it.each([
        ['ice ahead of snow cover', ['snow covered', 'none'], ['icy', 'none'], 'Icy'],
        ['a closure ahead of ice', ['icy', 'none'], ['snow covered', 'road closed'], 'Road closed'],
        ['a traction rule ahead of slush', ['slushy', 'none'], ['patchy snow', 'Traction devices required'], 'Patchy snow'],
        ['slush ahead of wet', ['wet', 'none'], ['slushy', 'none'], 'Slushy'],
    ])('"Now" puts %s, whichever UDOT lists first', (_, [firstRoad, firstRule], [secondRoad, secondRule], expected) => {
        const report = (roadCondition, restriction) => (
            { name: roadCondition, roadCondition, restriction, udot: classifyUdotRoad(roadCondition, '', restriction, { major: true }) });
        const pair = [report(firstRoad, firstRule), report(secondRoad, secondRule)];
        expect(currentStatus(pair, [], true).text).toBe(expected);
        expect(currentStatus([...pair].reverse(), [], true).text).toBe(expected);
    });

    it('ranks the kinds as the server does, and a worse kind is never a milder colour on a major route', () => {
        expect(KIND_ORDER).toEqual([...ROAD_KINDS]);
        const reports = [
            ['snow covered', 'road closed'], ['icy', 'none'], ['snow packed', 'none'], ['dry', 'Chains required'],
            ['slushy', 'none'], ['wet', 'none'], ['dry', 'none'], ['', 'none']
        ].map(([roadCondition, restriction]) => classifyUdotRoad(roadCondition, '', restriction, { major: true }));
        expect(reports.map(report => report.kind)).toEqual(KIND_ORDER);
        const colours = ['red', 'yellow', 'green', 'gray'];
        const order = reports.map(report => colours.indexOf(report.condition));
        expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it('puts the worst "Now" first and rows with no report last', () => {
        const data = roads();
        data.segments.forEach(segment => {
            if (segment.majorRoute === 'US-40') Object.assign(segment, { roadCondition: 'dry', udot: classifyUdotRoad('dry', '', 'none') });
        });
        const rows = buildCorridorRows({ roads: data, events: events([]) }, forecast(), NOW);
        expect(rows.map(row => [row.road.name, row.now.level])).toEqual(
            [['US-191', 'danger'], ['US-40', 'clear'], ['Local Basin Roads', 'unavailable']]);
    });

    it('does not change what it was given', () => {
        const data = { roads: roads(), events: events() };
        const source = forecast();
        const before = JSON.stringify([data, source]);
        buildCorridorRows(data, source, NOW);
        expect(JSON.stringify([data, source])).toBe(before);
    });
});

describe('incidents', () => {
    it('reach a row by the route the server read, never by a keyword', () => {
        const rows = buildCorridorRows({ roads: roads(), events: events([
            ...fixture('udot_events_20261204.json').map(incident),
            // "price" once put this on the SR-87 row.
            incident({ roadwayName: 'US 6 Price Canyon', latitude: 39.75, longitude: -110.9, eventType: 'roadwork' }),
        ]) }, forecast(), NOW);
        expect(named(rows, 'US-191').incidents).toEqual({ level: 'danger', text: '1 closure' });
        expect(named(rows, 'US-191').events.map(event => event.roadwayName)).toEqual(['US 191']);
        expect(named(rows, 'US-40').incidents).toEqual({ level: 'clear', text: 'None reported' });
        expect(rows.flatMap(row => row.events)).toHaveLength(1);
    });

    it('a full closure is "Road closed" now, even where UDOT\'s road report has not caught up', () => {
        const rows = buildCorridorRows({ roads: roads(), events: events([{ roadwayName: 'US 40', majorRoute: 'US-40', isFullClosure: true }]) }, null, NOW);
        expect(named(rows, 'US-40').now).toEqual({ level: 'danger', text: 'Road closed' });
        expect(named(rows, 'US-40').incidents).toEqual({ level: 'danger', text: '1 closure' });
    });

    it.each([
        [{ startDate: '2026-12-05T04:38:00Z' }, 1],
        [{ startDate: '2026-12-05T04:38:00.001Z' }, 0],
        [{ startDate: '2026-12-01T18:00:00Z', plannedEndDate: '2026-12-05T04:38:00Z' }, 1],
        [{ plannedEndDate: '2026-12-05T04:37:59.999Z' }, 0],
        [{}, 1]
    ])('leave out a future or ended event, and keep an undated one: %j', (dates, count) => {
        const rows = buildCorridorRows({ roads: roads(), events: events([{ majorRoute: 'US-40', eventType: 'roadwork', ...dates }]) }, null, NOW);
        expect(named(rows, 'US-40').events).toHaveLength(count);
    });

    it('are "No data" on the local roads row, which no highway names', () => {
        const local = named(buildCorridorRows({ roads: roads(), events: events() }, forecast(), NOW), 'Local Basin Roads');
        expect(local.incidents).toMatchObject({ level: 'unavailable', text: 'No data' });
        expect(local.incidents.description).toMatch(/advisories/);
        expect(local.now).toEqual({ level: 'unavailable', text: 'No UDOT report' });
        expect(local.pointNames).toEqual(['Altamont']);
        expect(local.periods.map(period => forecastStatus(period).level)).toEqual(Array(4).fill('caution'));
    });
});

describe('a feed that is down', () => {
    it.each([
        ['the request failed', null],
        ['the server answered 503', { success: false, status: 'unavailable' }],
        ['UDOT is not answering and nothing is held', { success: true, feedUnavailable: true, events: [] }],
    ])('incidents are "No data", not "None reported", when %s', (_, feed) => {
        const rows = buildCorridorRows({ roads: roads(), events: feed }, null, NOW);
        expect(named(rows, 'US-40').incidents).toEqual({ level: 'unavailable', text: 'No data' });
        expect(named(rows, 'US-40').now.text).toBe('Snow covered');
    });

    it('still shows the last closure UDOT sent, and "No data" for a road with none in that list', () => {
        const held = { success: true, feedUnavailable: true, events: [{ majorRoute: 'US-191', isFullClosure: true, cached: true }] };
        const rows = buildCorridorRows({ roads: roads(), events: held }, null, NOW);
        expect(named(rows, 'US-191').incidents).toEqual({ level: 'danger', text: '1 closure' });
        expect(named(rows, 'US-40').incidents).toEqual({ level: 'unavailable', text: 'No data' });
    });

    it.each([
        ['the request failed', null],
        ['UDOT\'s road reports are unavailable', { status: 'unavailable', segments: [] }],
    ])('leaves the forecast rows, with "Now" as "No data", when %s', (_, data) => {
        const rows = buildCorridorRows({ roads: data, events: events() }, forecast(), NOW);
        // The closure in UDOT's incident feed is still shown, and still sorts first.
        expect(rows.map(row => row.road.name)).toEqual(['US-191 North-South', 'US-40 Corridor', 'Local Basin Roads']);
        expect(rows[0].now).toEqual({ level: 'danger', text: 'Road closed' });
        expect(named(rows, 'US-40 Corridor').now).toEqual({ level: 'unavailable', text: 'No data' });
        expect(forecastStatus(named(rows, 'US-40 Corridor').periods[0]).level).toBe('clear');
    });

    it('lists no road at all when neither feed names one', () => {
        expect(buildCorridorRows({ roads: null, events: null }, null, NOW)).toEqual([]);
        expect(buildCorridorRows(null, null, NOW)).toEqual([]);
    });
});

describe('the forecast columns', () => {
    it('are the hours still ahead, named by the clock: none is in the past', () => {
        const columns = forecastColumns(forecast(), NOW);
        expect(columns.map(column => column.label)).toEqual(['11 PM', '1 AM', '4 AM', '7 AM']);
        expect(columns.map(column => column.hour)).toEqual([4, 6, 9, 12]);
        expect(columns.every(column => Date.parse(column.validTime) > NOW)).toBe(true);
    });

    it.each([
        ['just after the run', '2026-12-05T02:50:00Z', [2, 4, 7, 12]],
        ['three hours in, when the server stops serving the run', '2026-12-05T05:00:00Z', [4, 6, 9, 12]],
        ['with one hour of the run left', '2026-12-05T13:30:00Z', [12]],
        ['after the run has ended', '2026-12-05T14:00:00Z', []],
    ])('%s', (_, now, hours) => {
        expect(forecastColumns(forecast(), Date.parse(now)).map(column => column.hour)).toEqual(hours);
    });

    it('are none without a forecast', () => {
        expect(forecastColumns(null, NOW)).toEqual([]);
    });

    it('every row reads the same hours as the headings, and "No data" where the run has none left', () => {
        const row = named(buildCorridorRows({ roads: roads(), events: events() }, forecast(), NOW), 'US-40');
        expect(row.periods.map(period => period.hour)).toEqual([4, 6, 9, 12]);
        const late = named(buildCorridorRows({ roads: roads(), events: events() }, forecast(), Date.parse('2026-12-05T13:30:00Z')), 'US-40');
        expect(late.periods.map(period => forecastStatus(period).text)).toEqual(['Clear', 'No data', 'No data', 'No data']);
    });

    it('keeps HRRR classifications and formats the short gust label in the selected units', () => {
        const row = named(buildCorridorRows({ roads: roads(), events: events() }, forecast(), NOW), 'US-191');
        expect(forecastStatus(row.periods[0])).toMatchObject({ level: 'danger', text: 'Gusts 47 mph' });
        unitsSystem.isMetric = true;
        expect(forecastStatus(row.periods[0])).toMatchObject({ level: 'danger', text: 'Gusts 76 km/h' });
    });
});

// A page small enough to hold: elements keep what is set on them, and `text` reads them back.
class Node {
    constructor(tag) { Object.assign(this, { tag, children: [], dataset: {}, attributes: {}, className: '', textContent: '' }); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener() {}
    contains() { return false; }
    get all() { return this.children.flatMap(child => [child, ...child.all]); }
    querySelector(selector) { return this.all.find(node => node.className.split(' ').includes(selector.slice(1))) ?? null; }
    get text() { return [this.textContent, ...this.children.map(child => child.text)].join(' ').replace(/\s+/g, ' ').trim(); }
}

describe('the table on the page', () => {
    let body;
    let headings;
    let cache;

    const page = () => {
        body = new Node('tbody');
        body.append(Object.assign(new Node('tr'), { textContent: 'Loading corridor conditions…' }));
        headings = [1, 2, 3, 4].map(() => Object.assign(new Node('th'), { textContent: 'Forecast' }));
        globalThis.document = {
            activeElement: null,
            createElement: tag => new Node(tag),
            getElementById: id => (id === 'corridor-summary-body' ? body : null),
            querySelectorAll: () => headings
        };
        cache = { getData: jest.fn().mockResolvedValue(roads()) };
        globalThis.roadWeatherDataCache = cache;
        globalThis.fetch = jest.fn().mockResolvedValue({ json: async () => events() });
        return new CorridorTable(() => {
            const card = new Node('article');
            card.append(Object.assign(new Node('div'), { className: 'hrrr-period-hazard' }));
            return card;
        });
    };
    const rowText = name => body.children.find(row => row.className === 'corridor-row' && row.text.includes(name))?.text;

    beforeEach(() => { jest.spyOn(Date, 'now').mockReturnValue(NOW); });
    afterEach(() => { delete globalThis.document; delete globalThis.roadWeatherDataCache; delete globalThis.fetch; });

    it('says "Loading" until the reports answer, then names the columns by the clock', async () => {
        const table = page();
        table.setForecast(forecast());
        expect(body.text).toBe('Loading corridor conditions…');
        await table.init();
        expect(headings.map(heading => heading.textContent)).toEqual(['11 PM', '1 AM', '4 AM', '7 AM']);
        expect(body.children.filter(row => row.className === 'corridor-row')).toHaveLength(3);
        expect(rowText('US-40')).toMatch(/Hazard: Snow covered .*Clear: None reported$/);
        expect(rowText('US-191')).toMatch(/Hazard: Road closed .*Hazard: 1 closure$/);
    });

    it('lists each stretch in UDOT\'s words when a road is opened, with the report\'s time', async () => {
        const table = page();
        await table.init();
        const detail = body.children.find(row => row.id === 'corridor-detail-us40').text;
        expect(detail).toContain('US-40 Through Daniels Canyon Hazard: Snow covered, traction devices required for all vehicles');
        expect(detail).toContain('US-40 Through Roosevelt Caution: Slushy');
        expect(detail).toContain('US-40 Through Vernal to Colorado Stateline Caution: Wet');
        expect(detail).toContain('UDOT report; updated Dec 4, 2026, 10:04 AM MST.');
        const closed = body.children.find(row => row.id === 'corridor-detail-us191').text;
        expect(closed).toContain('US-191 Duchesne to Helper through Indian Canyon Hazard: Road closed');
        expect(closed).not.toContain('Road closed, road closed');
    });

    it('a failed incidents request leaves the road reports standing', async () => {
        const table = page();
        globalThis.fetch.mockRejectedValue(new Error('offline'));
        await table.init();
        expect(rowText('US-40')).toMatch(/Hazard: Snow covered .*No data: No data$/);
    });

    it('a failed road request leaves the incidents, and no report is made up', async () => {
        const table = page();
        cache.getData.mockRejectedValue(new Error('offline'));
        table.setForecast(forecast());
        await table.init();
        expect(rowText('US-40 Corridor')).toMatch(/^› US-40 Corridor No data: No data /);
        expect(rowText('US-191 North-South')).toMatch(/Hazard: Road closed .*Hazard: 1 closure$/);
    });

    it('asks the server again on the page\'s timer, and takes the new report', async () => {
        const table = page();
        await table.init();
        expect(cache.getData).toHaveBeenLastCalledWith({ refresh: false });
        const reopened = roads();
        reopened.segments.forEach(segment => {
            if (segment.majorRoute === 'US-191') Object.assign(segment, { roadCondition: 'dry', restriction: 'none', udot: classifyUdotRoad('dry', '', 'none') });
        });
        cache.getData.mockResolvedValue(reopened);
        globalThis.fetch.mockResolvedValue({ json: async () => events([]) });
        await table.refresh({ refresh: true });
        expect(cache.getData).toHaveBeenLastCalledWith({ refresh: true });
        expect(rowText('US-191')).toMatch(/Clear: Dry .*Clear: None reported$/);
    });

    it('says so when neither feed names a road, and leaves the headings plain', async () => {
        const table = page();
        cache.getData.mockRejectedValue(new Error('offline'));
        await table.init();
        expect(body.text).toBe('No road report or forecast is available just now.');
        expect(headings.map(heading => heading.textContent)).toEqual(Array(4).fill('Forecast'));
    });
});

describe('the page markup', () => {
    it('has four forecast headings for the script to name, and no "+1h"', () => {
        const html = read('../../../views/roads.html');
        expect(html.match(/data-corridor-hour/g)).toHaveLength(4);
        expect(html).not.toMatch(/\+\d+h</);
    });
});
