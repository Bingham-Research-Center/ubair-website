import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

// The roads map asks the site for its layers again every five minutes (#485). It was drawn
// once, at page load, while the advisories list and the corridor table beside it kept
// refreshing. A redraw makes every marker and line again, so two things are held to here: a
// popup the reader opened is not closed by one, and the keyboard stays where it was.

const read = (name) => readFileSync(new URL(`../roads/${name}.js`, import.meta.url), 'utf8');
const settle = () => new Promise((resolve) => setImmediate(resolve));

const FEEDS = {
    '/api/road-weather': 'roads',
    '/api/traffic-events/map': 'events',
    '/api/road-weather/snow-plows': 'plows',
    '/api/road-weather/mountain-passes': 'passes',
};

// An element that keeps what is set on it.
class Node {
    constructor(tag) {
        Object.assign(this, { tag, children: [], className: '', dataset: {}, hidden: false, style: {}, focused: null });
        this.classList = { toggle() {} };
    }
    getBoundingClientRect() { return { height: 0 }; }
    focus(options) { this.focused = options; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute() {}
    addEventListener() {}
    closest() { return null; }
    get all() { return this.children.flatMap((child) => [child, ...child.all]); }
}

const stretch = (id, condition) => ({
    id, name: id, source: 'UDOT', coordinates: [[40.3, -110], [40.4, -110]],
    lastUpdated: '2026-12-06T21:00:00.000Z', overallCondition: { condition, status: 'Reported', sources: [] },
});

function browser() {
    const box = new Node('road-stretch-box');
    const nodes = { 'road-stretch-box': box };
    const answers = {
        roads: { status: 'available', segments: [stretch('US-40 Through Roosevelt', 'green')], stations: [], cameras: [], cameraDetections: [] },
        events: { success: true, events: [{ id: 1 }] },
        plows: { success: true, plows: [{ id: 2 }] },
        passes: { success: true, passes: [{ id: 3 }] },
    };
    const fetch = jest.fn(async (url) => {
        if (!FEEDS[url]) throw new Error(`Unexpected request: ${url}`);
        return { ok: true, json: async () => answers[FEEDS[url]] };
    });
    const document = {
        activeElement: null,
        hidden: false,
        addEventListener: jest.fn(),
        createElement: (tag) => new Node(tag),
        getElementById: (id) => (nodes[id] ??= new Node(id)),
        querySelector: (selector) => selector === '#road-stretch-box .road-stretch-close'
            ? box.all.find((node) => node.className === 'road-stretch-close') ?? null : null,
    };
    const part = () => {
        const element = new Node('path');
        const handlers = {};
        return { on(type, handler) { handlers[type] = handler; }, fire(type) { handlers[type]?.(); }, getElement: () => element };
    };
    const context = vm.createContext({
        fetch, document,
        console: { error: jest.fn() },
        window: { dispatchEvent: jest.fn() },
        CustomEvent: class { constructor(type) { this.type = type; } },
        setInterval: jest.fn(() => 7),
        setTimeout: jest.fn(),
        updateConditionCards: jest.fn(),
        L: {
            polyline: part,
            circleMarker: part,
            layerGroup: (layers) => ({ addTo(map) { map.layers.add(this); layers.forEach((layer) => layer.fire('add')); return this; } }),
        },
    });
    for (const name of ['utils', 'DataCache', 'RoadWeatherMap']) vm.runInContext(read(name), context);

    const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
    const handlers = {};
    map.map = {
        layers: new Set(),
        removeLayer(layer) { this.layers.delete(layer); },
        on(type, handler) { handlers[type] = handler; },
    };
    map.roadLines = null;
    // What each feed's answer is drawn with.
    const drawn = {
        events: map.addTrafficEventsToMap = jest.fn(),
        plows: map.renderSnowPlows = jest.fn(),
        passes: map.renderMountainPasses = jest.fn(),
        stations: map.renderWeatherStations = jest.fn(),
        restAreas: map.renderRestAreas = jest.fn(),
    };
    map.renderTrafficCameras = jest.fn();
    map.startAutoRefresh();

    return {
        map, fetch, drawn, answers, document, box, context,
        asked: () => fetch.mock.calls.map(([url]) => url).sort(),
        tick: async () => { context.setInterval.mock.calls[0][0](); await settle(); },
        openPopup: () => handlers.popupopen(),
        // Leaflet says the popup has closed; the map looks again once the click is over.
        closePopup: () => handlers.popupclose(),
        afterClick: async () => { context.setTimeout.mock.calls.at(-1)[0](); await settle(); },
        hit: (id) => map.roadStretches.get(id).hit.getElement(),
    };
}

describe('the roads map asks again on a timer', () => {
    it('every five minutes', () => {
        const { map, context } = browser();
        expect(context.setInterval).toHaveBeenCalledWith(expect.any(Function), 5 * 60 * 1000);
        expect(map.refreshTimer).toBe(7);
    });

    it('for roads, incidents, plows and passes, then redraws the Basin summary; rest areas are drawn once', async () => {
        const { map, tick, asked, drawn, answers, context } = browser();
        await tick();
        expect(asked()).toEqual(Object.keys(FEEDS).sort());
        expect(drawn.events).toHaveBeenCalledWith(answers.events.events);
        expect(drawn.plows).toHaveBeenCalledWith(answers.plows.plows);
        expect(drawn.passes).toHaveBeenCalledWith(answers.passes.passes);
        expect(drawn.stations).toHaveBeenCalledWith(answers.roads.stations);
        expect(drawn.restAreas).not.toHaveBeenCalled();
        expect([...map.roadStretches.keys()]).toEqual(['US-40 Through Roosevelt']);
        expect(context.updateConditionCards).toHaveBeenCalledTimes(1);
    });

    it('but not while the tab is hidden (roadsPageTimers.test.js has the timer)', async () => {
        const { tick, fetch, document } = browser();
        document.hidden = true;
        await tick();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('and draws what the server holds now, not the answer the page already had', async () => {
        const { map, tick, answers, context } = browser();
        await map.loadRoadWeatherData();
        // A tick comes just under five minutes after the last answer, which any other reader
        // would still be given.
        vm.runInContext('roadWeatherDataCache', context).lastUpdated -= 299000;
        answers.roads = { ...answers.roads, segments: [stretch('US-40 Through Roosevelt', 'red')] };
        await tick();
        expect(map.roadStretches.get('US-40 Through Roosevelt').segment.condition).toBe('red');
    });
});

describe('a redraw leaves an open popup alone', () => {
    it('asks for nothing while one is open, and redraws when it closes', async () => {
        const { map, tick, openPopup, closePopup, afterClick, fetch, drawn } = browser();
        openPopup();
        await tick();
        expect(fetch).not.toHaveBeenCalled();
        expect(map.refreshWaiting).toBe(true);

        closePopup();
        await afterClick();
        expect(drawn.plows).toHaveBeenCalledTimes(1);
        expect(drawn.events).toHaveBeenCalledTimes(1);
        expect(map.roadStretches.size).toBe(1);
        expect(map.refreshWaiting).toBe(false);
    });

    it('keeps waiting when the reader goes from one marker straight to the next', async () => {
        const { tick, openPopup, closePopup, afterClick, fetch, drawn } = browser();
        openPopup();
        await tick();
        // One click on another marker: its popup opens as the first closes.
        closePopup();
        openPopup();
        await afterClick();
        expect(fetch).not.toHaveBeenCalled();

        closePopup();
        await afterClick();
        expect(drawn.plows).toHaveBeenCalledTimes(1);
    });

    it('does not draw an answer that arrives after a popup has opened', async () => {
        const { map, openPopup, closePopup, afterClick, fetch, drawn, context } = browser();
        const answer = fetch.getMockImplementation();
        let arrive;
        const onItsWay = new Promise((resolve) => { arrive = resolve; });
        fetch.mockImplementation(async (url) => { await onItsWay; return answer(url); });
        context.setInterval.mock.calls[0][0]();
        await settle();
        expect(fetch).toHaveBeenCalledTimes(4);
        openPopup();
        arrive();
        await settle();
        expect(drawn.plows).not.toHaveBeenCalled();
        expect(drawn.passes).not.toHaveBeenCalled();
        expect(drawn.events).not.toHaveBeenCalled();
        expect(drawn.stations).not.toHaveBeenCalled();
        expect(map.roadStretches.size).toBe(0);
        expect(context.window.dispatchEvent).not.toHaveBeenCalled();
        expect(map.refreshWaiting).toBe(true);

        closePopup();
        await afterClick();
        expect(drawn.plows).toHaveBeenCalledTimes(1);
        expect(drawn.passes).toHaveBeenCalledTimes(1);
        expect(drawn.events).toHaveBeenCalledTimes(1);
        expect(map.roadStretches.size).toBe(1);
        // The road report that arrived a moment ago is the one drawn: it is not asked for twice.
        expect(fetch.mock.calls.filter(([url]) => url === '/api/road-weather')).toHaveLength(1);
    });

    it('nor a failure: the map on the forecast is redrawn by that notice, which would close a forecast popup', async () => {
        const { map, openPopup, fetch, context } = browser();
        let fail;
        fetch.mockImplementation(() => new Promise((resolve, reject) => { fail = reject; }));
        const loading = map.loadRoadWeatherData({ refresh: true });
        await settle();
        openPopup();
        fail(new Error('offline'));
        await loading;
        expect(map.roadFeedUnavailable).toBe(false);
        expect(context.window.dispatchEvent).not.toHaveBeenCalled();
        expect(map.refreshWaiting).toBe(true);
    });

    it('but is not held up by the camera tour, whose popups are the page\'s own', async () => {
        const { map, tick, openPopup, drawn } = browser();
        map.cameraCycleActive = true;
        openPopup();
        await tick();
        expect(drawn.plows).toHaveBeenCalledTimes(1);
        expect(map.refreshWaiting).toBe(false);
    });

    it('a popup closing with no redraw waiting asks for nothing', async () => {
        const { openPopup, closePopup, afterClick, fetch } = browser();
        openPopup();
        closePopup();
        await afterClick();
        expect(fetch).not.toHaveBeenCalled();
    });
});

describe('a redraw leaves the keyboard where it was', () => {
    const name = 'US-40 Through Roosevelt';

    it('on the same stretch, whose line is made again', async () => {
        const { map, tick, hit, document } = browser();
        await map.loadRoadWeatherData();
        const before = hit(name);
        document.activeElement = before;
        await tick();
        expect(hit(name)).not.toBe(before);
        expect(hit(name).focused).toEqual({ preventScroll: true });
    });

    it('on the Close button of the box, which is made again', async () => {
        const { map, tick, box, document } = browser();
        await map.loadRoadWeatherData();
        map.selectRoad(name);
        const close = () => box.all.find((node) => node.className === 'road-stretch-close');
        const before = close();
        before.closest = (selector) => selector === '#road-stretch-box' ? box : null;
        document.activeElement = before;
        await tick();
        expect(close()).not.toBe(before);
        expect(close().focused).toEqual({ preventScroll: true });
    });

    it('and takes it from nowhere else on the page', async () => {
        const { map, tick, hit, box, document } = browser();
        await map.loadRoadWeatherData();
        map.selectRoad(name);
        document.activeElement = new Node('input');
        await tick();
        expect(hit(name).focused).toBeNull();
        expect(box.all.every((node) => node.focused === null)).toBe(true);
    });
});
