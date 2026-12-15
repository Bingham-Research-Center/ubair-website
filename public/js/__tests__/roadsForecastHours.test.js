import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { forecastColumns } from '../roads/HRRRForecastModel.js';

// The map's hour buttons on /roads. They counted from the model's start, and a run arrives about
// 80 minutes after it begins, so "+1h" was always an hour already past. They are the hours still
// ahead of the clock now, the same four the corridor table has columns for.

const HOUR = 3600000;
const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);
const INIT = Date.parse('2026-12-08T04:00:00Z');
const forecast = () => ({
    model: 'hrrr', init_time: new Date(INIT).toISOString(), forecast_hours: HOURS,
    valid_times: HOURS.map((hour) => new Date(INIT + hour * HOUR).toISOString()), routes: {},
});
// 10:59 PM on 7 Dec, as it was seen on a phone: the 9 PM run's "+1h" was 10 PM.
const NOW = Date.parse('2026-12-08T05:59:00Z');

let Controller;
beforeAll(async () => {
    // The module boots itself on a page that has the panel; this one has none.
    globalThis.document = {
        readyState: 'complete', getElementById: () => null,
        createElement: () => ({ dataset: {}, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } }),
    };
    globalThis.window = { addEventListener: jest.fn() };
    ({ HRRRRoadForecastController: Controller } = await import('../roads/HRRRRoadForecast.js'));
});
afterAll(() => {
    for (const name of ['document', 'window']) delete globalThis[name];
});
afterEach(() => jest.restoreAllMocks());

// The buttons as the page makes them at a given time, with one hour already chosen.
function buttonsAt(now, selectedForecastIndex = 0) {
    jest.spyOn(Date, 'now').mockReturnValue(now);
    const panel = {
        forecast: forecast(), selectedForecastIndex, buttons: null,
        mapHours: { replaceChildren: (...buttons) => { panel.buttons = buttons; } },
        forecastModeButton: { disabled: true },
        updateMapControlState: jest.fn(), renderMapUnavailable: jest.fn(),
    };
    Controller.prototype.renderMapHourButtons.call(panel);
    return panel;
}

describe('the map\'s hour buttons', () => {
    it('are hours still ahead of the clock: none is already past', () => {
        const { buttons, forecastModeButton } = buttonsAt(NOW);
        expect(buttons.map((button) => button.textContent)).toEqual(['12 AM', '2 AM', '5 AM', '9 AM']);
        expect(buttons.map((button) => button.dataset.hrrrForecastIndex)).toEqual(['2', '4', '7', '11']);
        for (const button of buttons) {
            expect(Date.parse(forecast().valid_times[Number(button.dataset.hrrrForecastIndex)])).toBeGreaterThan(NOW);
        }
        expect(forecastModeButton.disabled).toBe(false);
    });

    it('are the corridor table\'s four columns, named as its headings are, with no "+1h"', () => {
        const { buttons } = buttonsAt(NOW);
        const columns = forecastColumns(forecast(), NOW);
        expect(columns).toHaveLength(4);
        expect(buttons.map((button) => button.textContent)).toEqual(columns.map((column) => column.label));
        expect(buttons.map((button) => Number(button.dataset.hrrrForecastIndex))).toEqual(columns.map((column) => column.index));
        expect(buttons.map((button) => button.attributes['aria-label']))
            .toEqual(columns.map((column) => `Show the HRRR forecast for ${column.label}`));
    });

    it('keep the hour the reader chose while it is ahead, and take the first when it has gone by', () => {
        // The page opens on the run's first hour, which is past by the time a run arrives.
        expect(buttonsAt(NOW, 0).selectedForecastIndex).toBe(2);
        expect(buttonsAt(NOW, 7).selectedForecastIndex).toBe(7);
        // 12:05 AM: the 12 AM button has gone, and a choice of it with it.
        const later = buttonsAt(NOW + 66 * 60000, 2);
        expect(later.buttons.map((button) => button.textContent)).toEqual(['1 AM', '3 AM', '6 AM', '9 AM']);
        expect(later.selectedForecastIndex).toBe(3);
    });

    it('are fewer as the run ends, and with no hour left the map\'s forecast is unavailable', () => {
        expect(buttonsAt(INIT + 11.5 * HOUR).buttons.map((button) => button.textContent)).toEqual(['9 AM']);
        const ended = buttonsAt(INIT + 12 * HOUR);
        expect(ended.renderMapUnavailable).toHaveBeenCalledTimes(1);
        expect(ended.buttons).toBeNull();
        expect(ended.forecastModeButton.disabled).toBe(true);
    });
});

describe('a refresh that fails', () => {
    const fail = (retaining, mapMode = 'forecast', popupHeld = false) => {
        globalThis.window.roadWeatherMap = { holdForPopup: jest.fn(() => popupHeld) };
        const panel = {
            mapMode, forecast: forecast(), panel: { dataset: {} }, statusElement: {}, metaElement: {},
            renderMapHourButtons: jest.fn(), applyMapMode: jest.fn(),
            renderRouteUnavailable: jest.fn(), renderMapUnavailable: jest.fn(),
        };
        Controller.prototype.renderUnavailable.call(panel, 'Forecast request failed (502)', retaining);
        return panel;
    };

    it('keeps the last run but makes its hour buttons again, so the clock cannot pass one', () => {
        const panel = fail(true);
        expect(panel.renderMapHourButtons).toHaveBeenCalledTimes(1);
        expect(panel.applyMapMode).toHaveBeenCalledTimes(1);
        expect(panel.renderMapUnavailable).not.toHaveBeenCalled();
        expect(panel.metaElement.textContent).toMatch(/showing the previous run/);
    });

    it('does not draw the map again under a popup the reader has open, or on current conditions', () => {
        expect(fail(true, 'forecast', true).applyMapMode).not.toHaveBeenCalled();
        expect(fail(true, 'observed').applyMapMode).not.toHaveBeenCalled();
    });

    it('with no run to keep, leaves the map\'s forecast unavailable as before', () => {
        const panel = fail(false);
        expect(panel.renderMapUnavailable).toHaveBeenCalledTimes(1);
        expect(panel.renderMapHourButtons).not.toHaveBeenCalled();
        expect(panel.applyMapMode).not.toHaveBeenCalled();
    });
});
