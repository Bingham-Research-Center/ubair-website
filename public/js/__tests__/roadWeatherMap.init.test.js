import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

// #485: with no size on the map's box, initMap() left without a map and init() went on to use
// it. The page threw, and the map that came 100 ms later stayed empty.

const read = (file) => readFileSync(new URL(`../roads/${file}`, import.meta.url), 'utf8');
const STEPS = ['setupMapControlCluster', 'setupCameraCycleControl', 'addLegend', 'loadRoadWeatherData',
    'loadTrafficEvents', 'loadSnowPlows', 'loadMountainPasses', 'loadRestAreas', 'startAutoRefresh'];

function page(size) {
    const timers = [];
    const box = { get offsetWidth() { return size.width; }, get offsetHeight() { return size.height; } };
    const leafletMap = { setView() { return this; }, dragging: { enable() {} }, createPane() {}, getPane: () => ({ style: {} }), on() {}, remove() {} };
    const made = jest.fn(() => leafletMap);
    const context = vm.createContext({
        console: { warn() {}, error() {} },
        document: { getElementById: () => box },
        setTimeout: (run, ms) => timers.push({ run, ms }),
        L: { map: made, tileLayer: () => ({ addTo() {} }) },
    });
    vm.runInContext(read('RoadWeatherMap.js'), context);
    const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
    const hadMap = [];
    for (const step of STEPS) map[step] = jest.fn(() => hadMap.push(Boolean(map.map)));
    const tick = () => timers.splice(0).forEach(({ run }) => run());
    return { map, made, timers, tick, hadMap };
}

describe('the roads map at start', () => {
    it('draws at once into a box that has a size', () => {
        const { map, made, timers, hadMap } = page({ width: 800, height: 500 });
        expect(map.init()).toBe(map);
        expect(made).toHaveBeenCalledTimes(1);
        for (const step of STEPS) expect(map[step]).toHaveBeenCalledTimes(1);
        expect(hadMap).toEqual(STEPS.map(() => true));
        expect(timers).toEqual([]);
    });

    it('does nothing without a map, and does not throw, while the box has no size', () => {
        const size = { width: 0, height: 0 };
        const { map, made, timers, tick } = page(size);
        expect(map.init()).toBe(map);
        expect(made).not.toHaveBeenCalled();
        for (const step of STEPS) expect(map[step]).not.toHaveBeenCalled();
        expect(timers.map(({ ms }) => ms)).toEqual([100]);

        size.width = 800;       // a width alone is still no size
        tick();
        expect(made).not.toHaveBeenCalled();
        for (const step of STEPS) expect(map[step]).not.toHaveBeenCalled();
        expect(timers.map(({ ms }) => ms)).toEqual([100]);
    });

    it('starts in full, once, when the box gets its size', () => {
        const size = { width: 0, height: 0 };
        const { map, made, timers, tick, hadMap } = page(size);
        map.init();
        Object.assign(size, { width: 800, height: 500 });
        tick();
        expect(made).toHaveBeenCalledTimes(1);
        for (const step of STEPS) expect(map[step]).toHaveBeenCalledTimes(1);
        expect(hadMap).toEqual(STEPS.map(() => true));
        expect(timers).toEqual([]);
    });
});

describe('the page at start', () => {
    function start(roadWeatherMap) {
        const timers = [];
        const mapStateManager = { initAutoSave: jest.fn(), shouldRestoreState: () => true, restoreMapState: jest.fn() };
        let ready;
        const noop = () => {};
        const context = vm.createContext({
            console: { warn() {}, error() {}, log() {} },
            // Only the map's box is on this page: each control's set-up leaves when its own is not.
            document: {
                addEventListener: (type, run) => { if (type === 'DOMContentLoaded') ready = run; },
                getElementById: (id) => (id === 'road-map' ? {} : null),
            },
            setTimeout: (run, ms) => timers.push({ run, ms }),
            window: { mapStateManager },
            RoadWeatherMap: function RoadWeatherMap() { return roadWeatherMap; },
            TrafficEventsManager: function TrafficEventsManager() {},
            updateConditionCards: noop, loadRouteConditions: noop,
        });
        vm.runInContext(read('initialization.js'), context);
        ready();
        const tick = () => timers.splice(0).forEach(({ run }) => run());
        return { mapStateManager, tick, timers };
    }

    it('keeps and restores the map view once the map exists, however long that takes', () => {
        const roadWeatherMap = { map: null, init() { return this; } };
        const { mapStateManager, tick, timers } = start(roadWeatherMap);
        tick();
        tick();
        expect(mapStateManager.initAutoSave).not.toHaveBeenCalled();
        expect(timers.map(({ ms }) => ms)).toEqual([100]);

        roadWeatherMap.map = { the: 'map' };
        tick();
        expect(mapStateManager.initAutoSave).toHaveBeenCalledWith(roadWeatherMap.map);
        expect(mapStateManager.restoreMapState).toHaveBeenCalledWith(roadWeatherMap.map);
        expect(timers).toEqual([]);
    });

    it('does so after the first 100 ms when the map is there from the start, as before', () => {
        const roadWeatherMap = { map: { the: 'map' }, init() { return this; } };
        const { mapStateManager, tick, timers } = start(roadWeatherMap);
        expect(timers.map(({ ms }) => ms)).toEqual([100]);
        expect(mapStateManager.initAutoSave).not.toHaveBeenCalled();
        tick();
        expect(mapStateManager.initAutoSave).toHaveBeenCalledTimes(1);
        expect(timers).toEqual([]);
    });
});
