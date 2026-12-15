import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

const source = readFileSync(new URL('../roads/ConditionCards.js', import.meta.url), 'utf8');

function browser() {
    const cards = {};
    const element = () => ({ textContent: '', title: '', removeAttribute(name) { delete this[name]; } });
    for (const type of ['road-conditions', 'visibility', 'precipitation', 'wind']) {
        const value = element();
        const classes = new Set();
        cards[type] = { value, classes, querySelector: () => value,
            classList: { add: name => classes.add(name), remove: (...names) => names.forEach(name => classes.delete(name)) } };
    }
    const freshness = element();
    const sourceLabel = element();
    const data = { stations: [{ name: 'UDOT Test Station', basinFloor: true, lastUpdated: '2026-09-15T05:00:00Z',
        condition: { condition: 'yellow', status: 'Caution' }, visibility: 5, surfaceStatus: 'wet', windSpeedGust: 20 }], cameraDetections: [] };
    const cache = { getData: jest.fn().mockResolvedValue(data) };
    const fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ current: { windSpeed: 10 } }) });
    const context = vm.createContext({
        roadWeatherDataCache: cache, fetch,
        console: { error: jest.fn(), warn: jest.fn() },
        unitsSystem: { formatVisibility: n => `${n} mi`, formatWindSpeed: n => `${n} mph`, formatWindSpeedFromKmh: n => `${n} km/h` },
        document: {
            getElementById: id => id === 'conditions-updated' ? freshness : id === 'conditions-source' ? sourceLabel : null,
            querySelector(selector) {
                const match = selector.match(/\.condition-card-compact\.([\w-]+)( \.value)?/);
                return match ? (match[2] ? cards[match[1]].value : cards[match[1]]) : null;
            }
        }
    });
    vm.runInContext(source, context);
    const update = vm.runInContext('updateConditionCards', context);
    const select = vm.runInContext('updateConditionCardsWithLocation', context);
    return { cards, freshness, sourceLabel, cache, fetch, data, update, select, updateLocation: select };
}

describe('condition card fallback', () => {
    it('does not use a road condition as precipitation after a location weather fetch fails', () => {
        const { cards, updateLocation } = browser();
        updateLocation({ condition: 'Clear' });
        expect(cards.precipitation.value.textContent).toBe('Not reported');
    });
    it('does not report dry precipitation for an unknown station surface', async () => {
        const { cards, cache, update } = browser();
        cache.getData.mockResolvedValue({ stations: [{ basinFloor: true, surfaceStatus: 'Unknown' }], cameraDetections: [] });
        await update();
        expect(cards.precipitation.value.textContent).toBe('Not reported');
        expect(cards['road-conditions'].value.textContent).toBe('Not reported');
    });
    it('clears stale station values and timestamps when only backup wind is available', async () => {
        const { cards, freshness, cache, update } = browser();
        await update();
        expect(cards['road-conditions'].value.textContent).toBe('Wet');
        expect(cards.wind.value.title).toContain('Test');
        cache.getData.mockRejectedValue(new Error('offline'));
        await update();
        for (const type of ['road-conditions', 'visibility', 'precipitation']) {
            expect(cards[type].value.textContent).toBe('Not reported');
        }
        expect(cards['road-conditions'].classes.size).toBe(0);
        expect(cards.wind.value.textContent).toBe('10 km/h');
        expect(cards.wind.value.title).toBeUndefined();
        expect(freshness.textContent).toBe('Backup wind data; update time unavailable');
        expect(freshness.title).toBeUndefined();
    });

    it('leaves all cards unavailable when both primary and backup requests fail', async () => {
        const { cards, freshness, cache, fetch, update } = browser();
        await update();
        cache.getData.mockRejectedValue(new Error('offline'));
        fetch.mockResolvedValue({ ok: false });
        await update();
        for (const card of Object.values(cards)) expect(card.value.textContent).toBe('Not reported');
        expect(freshness.textContent).toBe('Data update time unavailable');
    });

    it('removes an old wind tooltip when a later station snapshot has no wind', async () => {
        const { cards, cache, update } = browser();
        await update();
        cache.getData.mockResolvedValue({ stations: [{ name: 'Station', basinFloor: true, lastUpdated: '2026-09-15T05:10:00Z' }], cameraDetections: [] });
        await update();
        expect(cards.wind.value.textContent).toBe('Not reported');
        expect(cards.wind.value.title).toBeUndefined();
    });
});

describe('condition strip source and surface fields', () => {
    it.each(['Wet', 'Snow'])('keeps freezing %s pavement red in the Basin summary and selection', async surfaceStatus => {
        const { data, cards, update, select } = browser();
        data.stations[0].surfaceStatus = surfaceStatus;
        for (const temperature of [28, 32, 0]) {
            data.stations[0].surfaceTemp = temperature;
            await update({ resetSelection: true });
            expect(cards['road-conditions'].classes.has('level-red')).toBe(true);
            select({ surfaceStatus, roadTemp: temperature });
            expect(cards['road-conditions'].classes.has('level-red')).toBe(true);
        }
    });

    it.each([33, null, undefined, '', 'Unknown'])('does not invent freezing pavement from temperature %j', surfaceTemp => {
        const { cards, select } = browser();
        select({ surfaceStatus: 'Wet', surfaceTemp });
        expect(cards['road-conditions'].classes.has('level-yellow')).toBe(true);
        select({ surfaceStatus: 'Dry', surfaceTemp: 28, windSpeed: 45 });
        expect(cards['road-conditions'].classes.has('level-green')).toBe(true);
    });

    it('summarizes reported surfaces independently of high wind warnings', async () => {
        const { data, cards, sourceLabel, update } = browser();
        data.stations[0].condition = { condition: 'red', status: 'High Winds (45 mph)' };
        data.stations[0].surfaceStatus = 'Dry';
        data.stations[0].windSpeedGust = 45;
        await update();
        expect(cards['road-conditions'].value.textContent).toBe('Dry');
        expect(cards['road-conditions'].classes.has('level-green')).toBe(true);
        expect(cards.wind.value.textContent).toBe('45 mph');
        expect(sourceLabel.textContent).toBe('Basin summary · 1 floor station');
    });

    it('shows the selected station name and keeps surface, precipitation and wind separate', () => {
        const { cards, sourceLabel, select } = browser();
        select({ name: 'US-40 @ Test Station', sourceType: 'Station', surfaceStatus: 'Wet',
            condition: 'High Winds', windSpeed: 34, lastUpdated: '2026-09-15T05:00:00Z' });
        expect(sourceLabel.textContent).toBe('Station · US-40 @ Test Station');
        expect(cards['road-conditions'].value.textContent).toBe('Wet');
        expect(cards.wind.value.textContent).toBe('34 mph');
        expect(cards.precipitation.value.textContent).toBe('Not reported');
    });

    it('does not use an overall weather status when the surface report is missing', () => {
        const { cards, select } = browser();
        select({ name: 'Road', condition: 'Gusts 34 mph', roadCondition: 'High Winds', windSpeed: 34 });
        expect(cards['road-conditions'].value.textContent).toBe('Not reported');
        expect(cards.wind.value.textContent).toBe('34 mph');
    });

    it('retains a selected camera on a units refresh and returns to the summary on reset', async () => {
        const { cards, sourceLabel, cache, select, update } = browser();
        select({ name: 'SR-45 NB @ Milepost 29, UN', sourceType: 'Camera', snowLevel: 'light', windSpeed: 20, windSpeedUnit: 'km/h' });
        await update();
        expect(cache.getData).not.toHaveBeenCalled();
        expect(sourceLabel.textContent).toBe('Camera · SR-45 NB @ Milepost 29, UN');
        expect(cards['road-conditions'].value.textContent).toBe('Light snow');
        expect(cards.wind.value.textContent).toBe('20 km/h');
        await update({ resetSelection: true });
        expect(sourceLabel.textContent).toBe('Basin summary · 1 floor station');
        expect(cards['road-conditions'].value.textContent).toBe('Wet');
    });

    it('ignores a late response from a camera that is no longer selected', () => {
        const { cards, sourceLabel, select } = browser();
        const previous = { name: 'Previous camera', sourceType: 'Camera', windSpeed: 10 };
        select(previous);
        select({ name: 'New station', sourceType: 'Station', surfaceStatus: 'Dry', windSpeed: 0 });
        previous.windSpeed = 50;
        select(previous, { refresh: true });
        expect(sourceLabel.textContent).toBe('Station · New station');
        expect(cards.wind.value.textContent).toBe('0 mph');
        expect(cards['road-conditions'].value.textContent).toBe('Dry');
    });
});

describe('the Basin summary speaks for the Basin floor only', () => {
    // 1 Dec 2026: every floor station was dry, and a camera on SR-150 at milepost 50 (the north
    // slope, outside the Basin) saw light snow. The summary said "Snow" for the Basin.
    const floor = { name: 'US-40 @ Vernal', basinFloor: true, lastUpdated: '2026-12-01T01:40:00Z',
        surfaceStatus: 'Dry', precipitation: 'None', windSpeedGust: 9 };
    const pass = { name: 'US-40 @ Daniels Summit', basinFloor: false, lastUpdated: '2026-12-01T01:45:00Z',
        surfaceStatus: 'Snow', surfaceTemp: 28, precipitation: 'Snow', windSpeedGust: 41, visibility: 0.5 };
    const sr150 = { cameraName: 'SR-150 @ Milepost 50, SU', basinFloor: false, snowDetected: true,
        snowLevel: 'light', confidence: 0.74, cameraLocation: { lat: 40.94457, lng: -110.83905 } };

    it('ignores snow seen by a camera outside the Basin', async () => {
        const { cards, sourceLabel, cache, update } = browser();
        cache.getData.mockResolvedValue({ stations: [floor], cameraDetections: [sr150] });
        await update();
        expect(cards.precipitation.value.textContent).toBe('Dry');
        expect(cards['road-conditions'].value.textContent).toBe('Dry');
        expect(cards['road-conditions'].classes.has('level-green')).toBe(true);
        expect(sourceLabel.textContent).toBe('Basin summary · 1 floor station');
    });

    it('still reports snow seen by a camera on the floor', async () => {
        const { cards, cache, update } = browser();
        cache.getData.mockResolvedValue({ stations: [floor], cameraDetections: [{ ...sr150, basinFloor: true }] });
        await update();
        expect(cards.precipitation.value.textContent).toBe('Snow');
        expect(cards['road-conditions'].value.textContent).toBe('Snow detected by camera');
        expect(cards['road-conditions'].classes.has('level-yellow')).toBe(true);
    });

    it('takes surface, visibility, precipitation, wind and the update time from floor stations only', async () => {
        const { cards, freshness, cache, update } = browser();
        cache.getData.mockResolvedValue({ stations: [pass, floor], cameraDetections: [] });
        await update();
        expect(cards['road-conditions'].value.textContent).toBe('Dry');
        expect(cards.precipitation.value.textContent).toBe('Dry');
        expect(cards.wind.value.textContent).toBe('9 mph');
        expect(cards.wind.value.title).toContain('US-40 @');
        expect(cards.visibility.value.textContent).toBe('Not reported');
        expect(freshness.title).toBe(new Date(floor.lastUpdated).toLocaleString());
    });

    it.each([
        ['only stations off the floor', [pass]],
        ['stations the server did not mark', [{ ...floor, basinFloor: undefined }]],
        ['no stations', []]
    ])('is unavailable with %s, and never borrows the wider set', async (_, stations) => {
        const { cards, sourceLabel, cache, fetch, update } = browser();
        fetch.mockResolvedValue({ ok: false });
        cache.getData.mockResolvedValue({ stations, cameraDetections: [{ ...sr150, basinFloor: true }] });
        await update();
        for (const card of Object.values(cards)) {
            expect(card.value.textContent).toBe('Not reported');
            expect(card.classes.size).toBe(0);
        }
        expect(sourceLabel.textContent).toBe('Basin summary · weather data unavailable');
    });
});

// A UDOT station says only whether any precipitation is falling (#483).
describe('a station\'s precipitation, as UDOT sends it', () => {
    it.each([
        ['Yes', 'Yes'], ['0', 'None'], ['None', 'None'], ['none', 'None'], [' 0 ', 'None'], ['No', 'None'],
        [null, 'Not reported'], [undefined, 'Not reported'], ['', 'Not reported'],
    ])('%j reads %s on the card', (sent, shown) => {
        const { cards, select } = browser();
        select({ name: 'SR-35 @ Wolf Creek Pass', sourceType: 'Station', precipitation: sent });
        expect(cards.precipitation.value.textContent).toBe(shown);
    });
});
