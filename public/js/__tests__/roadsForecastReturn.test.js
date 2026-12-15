import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeAll, describe, expect, it, jest } from '@jest/globals';

// #485: the back button left the forecast controls dead, forecast popups opened off-screen on a
// phone, and an incident with no start time printed "Invalid Date".

const read = (file) => readFileSync(new URL(`../roads/${file}`, import.meta.url), 'utf8');

// A thing that listens, and can say how many listeners it has for an event.
function listener() {
    const heard = new Map();
    return {
        addEventListener(type, run, options) {
            heard.set(type, [...(heard.get(type) || []), { run, once: options?.once === true }]);
        },
        removeEventListener(type, run) {
            heard.set(type, (heard.get(type) || []).filter((entry) => entry.run !== run));
        },
        count: (type) => (heard.get(type) || []).length,
        async fire(type, event = {}) {
            const entries = heard.get(type) || [];
            heard.set(type, entries.filter((entry) => !entry.once));
            await Promise.all(entries.map((entry) => entry.run(event)));
        },
    };
}

const table = { init: jest.fn(async () => {}), refresh: jest.fn(), destroy: jest.fn() };
jest.unstable_mockModule('../roads/CorridorTable.js', () => ({ CorridorTable: function CorridorTable() { return table; } }));

let Controller;
let page;
let boot;

beforeAll(async () => {
    const timers = new Set();
    let nextTimer = 0;
    page = {
        window: Object.assign(listener(), {
            setInterval: () => { timers.add(++nextTimer); return nextTimer; },
            clearInterval: (id) => timers.delete(id),
        }),
        timers,
        buttons: [listener(), listener()],
        hours: listener(),
        units: listener(),
    };
    const elements = { 'hrrr-guidance-panel': {}, 'hrrr-guidance-status': {}, 'hrrr-guidance-meta': {},
        'hrrr-map-hours': page.hours, 'units-toggle': page.units };
    globalThis.window = page.window;
    globalThis.document = {
        readyState: 'loading',
        addEventListener: (type, run) => { if (type === 'DOMContentLoaded') boot = run; },
        getElementById: (id) => elements[id] ?? null,
        querySelectorAll: () => page.buttons,
        querySelector: () => null,
    };
    globalThis.unitsSystem = { isMetric: false };
    // The page's own timer where it has one (roads/utils.js), the browser's where it does not.
    globalThis.everyWhileVisible = (run, ms) => page.window.setInterval(run, ms);
    ({ HRRRRoadForecastController: Controller } = await import('../roads/HRRRRoadForecast.js'));
    Controller.prototype.load = jest.fn(async () => {});
});

describe('the forecast panel when the back button brings the page back', () => {
    const live = () => ({
        modeButtons: page.buttons.map((button) => button.count('click')),
        hours: page.hours.count('click'), units: page.units.count('click'),
        mapRedraws: page.window.count('roads-map:layers-rendered'),
        leaving: page.window.count('pagehide'), timers: page.timers.size,
    });
    const working = { modeButtons: [1, 1], hours: 1, units: 1, mapRedraws: 1, leaving: 1, timers: 1 };
    const tornDown = { modeButtons: [0, 0], hours: 0, units: 0, mapRedraws: 0, leaving: 0, timers: 0 };

    it('starts once on an ordinary load, whose own "pageshow" changes nothing', async () => {
        boot();
        await Promise.resolve();
        await page.window.fire('pageshow', { persisted: false });
        expect(live()).toEqual(working);
        expect(Controller.prototype.load).toHaveBeenCalledTimes(1);
        expect(table.init).toHaveBeenCalledTimes(1);
    });

    it('is torn down as the page leaves', async () => {
        await page.window.fire('pagehide');
        expect(live()).toEqual(tornDown);
    });

    it('works again when the page comes back, and asks for the forecast again', async () => {
        await page.window.fire('pageshow', { persisted: true });
        expect(live()).toEqual(working);
        expect(Controller.prototype.load).toHaveBeenCalledTimes(2);
        expect(table.init).toHaveBeenCalledTimes(2);
    });

    it('does so however many times the reader leaves and returns', async () => {
        await page.window.fire('pagehide');
        expect(live()).toEqual(tornDown);
        await page.window.fire('pageshow', { persisted: true });
        expect(live()).toEqual(working);
    });
});

describe('a forecast popup on the map', () => {
    const point = (name, lat) => ({ name, lat, lon: -110.1, forecasts: {
        temp_2m: [4], wind_gust: [4], visibility: [20], precip_1hr: [0], precip_type: ['none'] } });
    const forecast = { forecast_hours: [1], valid_times: ['2026-12-07T20:00:00Z'],
        routes: { us40: { name: 'US-40 Corridor', waypoints: [point('Summit', 40.1), point('Valley', 40.2)] } } };
    // US-40 as the map holds it: two stretches, the second drawn the other way, with a bend the
    // straight line from Summit to Valley would cut. A stretch of another road is left alone.
    const stretches = [
        { route: 'US-40', coordinates: [[40.1, -110.1], [40.15, -110.0]] },
        { route: 'US-40', coordinates: [[40.2, -110.1], [40.15, -110.0]] },
        { route: 'US-191', coordinates: [[40.1, -110.1], [40.2, -110.1]] },
    ];

    function draw(room, { roads = stretches, mapStatus = null } = {}) {
        const layers = [];
        const layer = (kind) => (shape) => {
            const made = { kind, shape, handlers: {}, bindPopup(content, options) { made.options = options; }, on(type, run) { made.handlers[type] = run; }, addTo() {} };
            layers.push(made);
            return made;
        };
        page.window.L = { layerGroup: () => ({ addTo() {} }), polyline: layer('line'), circleMarker: layer('point') };
        page.window.roadWeatherMap = { map: {}, popupRoom: () => room,
            roadStretches: new Map(roads.map((segment, id) => [id, { segment }])), lineFor: (segment) => segment.coordinates };
        Controller.prototype.renderForecastMapLayer.call({
            forecast, selectedForecastIndex: 0, mapStatus,
            clearForecastMapLayer() {}, hideCurrentRoadLayers() {}, createForecastPopup: () => 'popup',
        });
        return layers;
    }

    it('is bound with no fixed padding, on the line and on each point', () => {
        const layers = draw({ top: 12, bottom: 30 });
        expect(layers.map((made) => made.kind)).toEqual(['line', 'point', 'point']);
        for (const made of layers) expect(made.options).toEqual({ maxWidth: 300 });
    });

    it('is on a line drawn along the road itself, bend and all', () => {
        const status = {};
        const [line] = draw({ top: 12, bottom: 30 }, { mapStatus: status });
        expect(line.shape).toEqual([[40.1, -110.1], [40.15, -110.0], [40.15, -110.0], [40.2, -110.1]]);
        expect(status.textContent).toMatch(/The dashed line follows the road between forecast points\. Each dot is a forecast point\.$/);
    });

    it('is on the points alone until the map has the road: no line is drawn across country', () => {
        const status = {};
        const layers = draw({ top: 12, bottom: 30 }, { roads: [], mapStatus: status });
        expect(layers.map((made) => made.kind)).toEqual(['point', 'point']);
        expect(status.textContent).not.toMatch(/dashed line/);
        expect(status.textContent).toMatch(/Each dot is a forecast point\.$/);
    });

    it.each([
        ['on a phone, where the controls sit above the map', { top: 12, bottom: 30 }],
        ['where the controls cover the map', { top: 120, bottom: 30 }],
    ])('takes the room the map has when it opens: %s', (_where, room) => {
        for (const made of draw(room)) {
            const popup = { options: { maxWidth: 300 }, update: jest.fn() };
            made.handlers.popupopen({ popup });
            expect(popup.options).toEqual({ maxWidth: 300, autoPanPaddingTopLeft: [12, room.top], autoPanPaddingBottomRight: [12, room.bottom] });
            expect(popup.update).toHaveBeenCalledTimes(1);
        }
    });
});

// The map itself, as the page's classic scripts.
function roadMap({ map, controls, strip }) {
    const rect = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });
    const popups = [];
    const context = vm.createContext({
        console: { error() {} },
        document: {
            getElementById: () => rect(...controls),
            querySelector: () => (strip ? { hidden: strip.hidden === true, ...rect(strip.top, strip.bottom) } : null),
        },
        L: { divIcon: (value) => value, marker: () => ({ bindPopup(content) { popups.push(content); }, addTo() {} }) },
    });
    for (const file of ['utils.js', 'RoadWeatherMap.js']) vm.runInContext(read(file), context);
    const made = vm.runInContext('new RoadWeatherMap("road-map")', context);
    made.map = { getContainer: () => rect(...map), removeLayer() {} };
    return { made, popups };
}

describe('the room a popup has on the map', () => {
    it('is the whole map on a phone', () => {
        const { made } = roadMap({ map: [315, 821], controls: [109, 309], strip: { top: 829, bottom: 996 } });
        expect(made.popupRoom()).toEqual({ top: 12, bottom: 30 });
    });

    it('is clear of the controls and the summary where they cover the map', () => {
        const { made } = roadMap({ map: [107, 735], controls: [119, 215], strip: { top: 618, bottom: 707 } });
        expect(made.popupRoom()).toEqual({ top: 120, bottom: 131 });
    });

    it('runs to the foot of the map while the forecast hides the summary', () => {
        const { made } = roadMap({ map: [107, 735], controls: [119, 215], strip: { top: 618, bottom: 707, hidden: true } });
        expect(made.popupRoom()).toEqual({ top: 120, bottom: 30 });
    });
});

describe('an incident popup on the map', () => {
    const incident = { id: 1, latitude: 40.3, longitude: -110, name: 'Crash', roadwayName: 'US-40', eventType: 'accidentsAndIncidents',
        lastUpdated: '2026-12-07T15:18:33Z' };
    const popupFor = (event) => {
        const { made, popups } = roadMap({ map: [0, 500], controls: [0, 0] });
        made.addRoadClosureOverlays = () => {};
        made.addTrafficEventsToMap([{ ...incident, ...event }]);
        return popups[0];
    };

    it('gives its start and end in Mountain time, as the line above them is', () => {
        const popup = popupFor({ startDate: '2026-12-07T15:00:00Z', plannedEndDate: '2026-12-08T01:30:00Z' });
        expect(popup).toContain('<strong>Start:</strong> Dec 7, 2026, 8:00 AM MST<br>');
        expect(popup).toContain('<strong>End:</strong> Dec 7, 2026, 6:30 PM MST');
        expect(popup).toContain('updated Dec 7, 2026, 8:18 AM MST');
    });

    it.each([[undefined], [null], [''], ['not a date']])('says nothing of a start it was not given (%p)', (startDate) => {
        const popup = popupFor({ startDate, plannedEndDate: '2026-12-08T01:30:00Z' });
        expect(popup).not.toMatch(/Invalid Date|Start:|1969|1970/);
        expect(popup).toContain('<strong>End:</strong> Dec 7, 2026, 6:30 PM MST');
    });

    it('says nothing of either when it has neither', () => {
        expect(popupFor({})).not.toMatch(/Invalid Date|Start:|End:/);
    });
});
