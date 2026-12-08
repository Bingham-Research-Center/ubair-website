import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';

// The /roads page has three five-minute timers: the map's, the advisories list's, and the
// forecast panel's, which also refreshes the corridor table (#485). All three run through
// `everyWhileVisible`, so a tab nobody is looking at asks the site for nothing, and one that
// is looked at again catches up at once. The forecast panel's timer also draws the map's
// forecast layer again, which must not close a popup the reader has open on it.

const read = (name) => readFileSync(new URL(`../roads/${name}.js`, import.meta.url), 'utf8');
const FIVE_MINUTES = 5 * 60 * 1000;

// A page with a clock, a tab that can be hidden, and one timer to fire by hand.
function page() {
    const clock = { now: 0 };
    const listeners = {};
    const document = {
        hidden: false,
        addEventListener: (type, handler) => { listeners[type] = handler; },
        getElementById: () => null, querySelectorAll: () => [], querySelector: () => null,
    };
    const context = vm.createContext({
        document, clockNow: () => clock.now, setInterval: jest.fn(() => 7),
        fetch: jest.fn(), console: { error() {} }, requestAnimationFrame() {},
    });
    vm.runInContext('Date.now = () => clockNow()', context);
    for (const name of ['utils', 'TrafficEventsManager']) vm.runInContext(read(name), context);
    return {
        context, clock,
        // The browser's timer comes due.
        due: () => context.setInterval.mock.calls.at(-1)[0](),
        hide: () => { document.hidden = true; listeners.visibilitychange(); },
        show: () => { document.hidden = false; listeners.visibilitychange(); },
    };
}

describe('a page timer that runs only while the tab is in view', () => {
    const start = () => {
        const browser = page();
        const tick = jest.fn();
        const timer = vm.runInContext('everyWhileVisible', browser.context)(tick, FIVE_MINUTES);
        return { ...browser, tick, timer };
    };

    it('ticks at its interval, and hands back the timer so it can be stopped', () => {
        const { context, tick, timer, due } = start();
        expect(context.setInterval).toHaveBeenCalledWith(expect.any(Function), FIVE_MINUTES);
        expect(timer).toBe(7);
        due();
        due();
        expect(tick).toHaveBeenCalledTimes(2);
    });

    it('asks for nothing while the tab is hidden', () => {
        const { tick, due, hide } = start();
        hide();
        due();
        due();
        expect(tick).not.toHaveBeenCalled();
    });

    it('catches up at once, and once, when a hidden tab that missed a tick is looked at again', () => {
        const { tick, clock, due, hide, show } = start();
        hide();
        clock.now = FIVE_MINUTES;
        due();
        clock.now = 47 * 60 * 1000;
        show();
        expect(tick).toHaveBeenCalledTimes(1);
        // Hidden and shown again a moment later: the tick just run is not run twice.
        hide();
        clock.now += 1000;
        show();
        expect(tick).toHaveBeenCalledTimes(1);
    });

    it('does not tick early for a tab hidden and shown between two ticks', () => {
        const { tick, clock, due, hide, show } = start();
        clock.now = 60 * 1000;
        hide();
        clock.now = 4 * 60 * 1000;
        show();
        expect(tick).not.toHaveBeenCalled();
        clock.now = FIVE_MINUTES;
        due();
        expect(tick).toHaveBeenCalledTimes(1);
    });
});

describe('the advisories list', () => {
    it('asks for incidents and alerts every five minutes, and not from a hidden tab', () => {
        const { context, due, hide } = page();
        const manager = vm.runInContext('Object.create(TrafficEventsManager.prototype)', context);
        Object.assign(manager, { loadAllEventsData: jest.fn(), loadAlerts: jest.fn() });
        manager.startAutoRefresh();
        expect(context.setInterval).toHaveBeenCalledWith(expect.any(Function), FIVE_MINUTES);
        due();
        expect(manager.loadAllEventsData).toHaveBeenCalledTimes(1);
        expect(manager.loadAlerts).toHaveBeenCalledTimes(1);
        hide();
        due();
        expect(manager.loadAllEventsData).toHaveBeenCalledTimes(1);
    });
});

describe('the forecast panel', () => {
    let Controller;
    beforeAll(async () => {
        // The module boots itself on a page that has the panel; this one has none.
        globalThis.document = { readyState: 'complete', getElementById: () => null };
        globalThis.window = { addEventListener: jest.fn() };
        ({ HRRRRoadForecastController: Controller } = await import('../roads/HRRRRoadForecast.js'));
    });
    afterAll(() => {
        for (const name of ['document', 'window', 'everyWhileVisible']) delete globalThis[name];
    });

    it('refreshes the forecast and the corridor table through the same timer', async () => {
        globalThis.everyWhileVisible = jest.fn(() => 9);
        const panel = {
            panel: {}, statusElement: {}, metaElement: {}, mapModeButtons: [], mapHours: null,
            refreshIntervalMs: FIVE_MINUTES, load: jest.fn(), destroy: jest.fn(),
            corridorTable: { init: jest.fn(), refresh: jest.fn() },
        };
        await Controller.prototype.init.call(panel);
        expect(globalThis.everyWhileVisible).toHaveBeenCalledWith(expect.any(Function), FIVE_MINUTES);
        expect(panel.refreshTimer).toBe(9);

        panel.load.mockClear();
        globalThis.everyWhileVisible.mock.calls[0][0]();
        expect(panel.load).toHaveBeenCalledWith({ isRefresh: true });
        expect(panel.corridorTable.refresh).toHaveBeenCalledWith({ refresh: true });
    });

    describe('with a new run in hand', () => {
        const render = (mapMode, popupHeld) => {
            const holdForPopup = jest.fn(() => popupHeld);
            globalThis.window.roadWeatherMap = { holdForPopup };
            const panel = {
                mapMode, forecast: { model: 'hrrr', init_time: new Date().toISOString() },
                panel: { dataset: {} }, statusElement: {}, metaElement: {},
                renderRouteForecasts: jest.fn(), renderMapHourButtons: jest.fn(), applyMapMode: jest.fn(),
            };
            Controller.prototype.renderForecast.call(panel);
            return { panel, holdForPopup };
        };

        it('draws the map\'s forecast layer again', () => {
            expect(render('forecast', false).panel.applyMapMode).toHaveBeenCalledTimes(1);
        });

        it('but not under a popup the reader has open: the map redraws, and this layer with it, when it closes', () => {
            const { panel, holdForPopup } = render('forecast', true);
            expect(panel.applyMapMode).not.toHaveBeenCalled();
            expect(holdForPopup).toHaveBeenCalledTimes(1);
            // The table and the hour buttons are not on the map, so they take the new run now.
            expect(panel.renderRouteForecasts).toHaveBeenCalledTimes(1);
            expect(panel.renderMapHourButtons).toHaveBeenCalledTimes(1);
        });

        it('and leaves a map showing current conditions alone, without asking it to wait', () => {
            const { panel, holdForPopup } = render('observed', true);
            expect(panel.applyMapMode).not.toHaveBeenCalled();
            expect(holdForPopup).not.toHaveBeenCalled();
        });
    });
});
