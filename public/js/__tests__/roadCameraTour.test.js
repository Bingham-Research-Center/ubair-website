import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from '@jest/globals';

// #485: switched on before the cameras were drawn, the tour stayed on and never showed one.

function tour() {
    const page = { hidden: false, ticks: [], cleared: [], opened: [], closed: 0, onMap: new Set() };
    const context = vm.createContext({
        console: { error() {} },
        document: { getElementById: () => null, get hidden() { return page.hidden; } },
        setInterval: (run, ms) => { page.ticks.push({ run, ms }); return page.ticks.length; },
        clearInterval: (id) => page.cleared.push(id),
    });
    for (const file of ['utils', 'RoadWeatherMap']) vm.runInContext(readFileSync(new URL(`../roads/${file}.js`, import.meta.url), 'utf8'), context);
    const roadMap = vm.runInContext('new RoadWeatherMap("road-map")', context);
    roadMap.map = { hasLayer: (marker) => page.onMap.has(marker), closePopup: () => { page.closed += 1; } };
    page.draw = (...names) => names.forEach((name) => {
        const marker = { openPopup: () => page.opened.push(name) };
        roadMap.cameraMarkers.set(name, marker);
        page.onMap.add(marker);
    });
    // A camera inside a cluster has a marker that is not on the map.
    page.cluster = (name) => roadMap.cameraMarkers.set(name, { openPopup: () => page.opened.push(name) });
    page.tick = () => page.ticks.at(-1).run();
    return { roadMap, page };
}

describe('the camera tour', () => {
    it('shows the first camera at once and the next every 8 seconds, round again', () => {
        const { roadMap, page } = tour();
        page.draw('a', 'b', 'c');
        roadMap.startCameraCycle();
        expect(page.opened).toEqual(['a']);
        expect(page.ticks.map((tick) => tick.ms)).toEqual([8000]);
        page.tick();
        page.tick();
        page.tick();
        expect(page.opened).toEqual(['a', 'b', 'c', 'a']);
    });

    it('switched on before the cameras are drawn, starts when they are', () => {
        const { roadMap, page } = tour();
        roadMap.startCameraCycle();
        page.tick();
        expect(page.opened).toEqual([]);
        expect(page.ticks).toHaveLength(1);

        page.draw('a', 'b');
        page.tick();
        page.tick();
        expect(page.opened).toEqual(['a', 'b']);
    });

    it('waits while the tab is hidden and goes on from where it was', () => {
        const { roadMap, page } = tour();
        page.draw('a', 'b', 'c');
        roadMap.startCameraCycle();
        const closedBefore = page.closed;
        page.hidden = true;
        page.tick();
        page.tick();
        expect(page.opened).toEqual(['a']);
        expect(page.closed).toBe(closedBefore);

        page.hidden = false;
        page.tick();
        expect(page.opened).toEqual(['a', 'b']);
    });

    it('still passes over a camera inside a cluster', () => {
        const { roadMap, page } = tour();
        page.draw('a');
        page.cluster('inside');
        page.draw('b');
        roadMap.startCameraCycle();
        page.tick();
        page.tick();
        expect(page.opened).toEqual(['a', 'b', 'a']);
    });

    it('stops its timer and closes the popup when switched off', () => {
        const { roadMap, page } = tour();
        page.draw('a');
        roadMap.startCameraCycle();
        const closedBefore = page.closed;
        roadMap.stopCameraCycle();
        expect(page.cleared).toEqual([1]);
        expect(roadMap.cameraCycleInterval).toBeNull();
        expect(page.closed).toBe(closedBefore + 1);
    });
});
