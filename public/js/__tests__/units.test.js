import fs from 'fs';
import { jest } from '@jest/globals';
import { UNITS_KEY, storeUnits, storedUnits, watchUnits } from '../units.js';

// One units choice for the site (issue 552): "U.S." unless the reader chose Metric, kept in
// the browser under the key the roads switch has always used.

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

describe('the stored units choice', () => {
    const original = { localStorage: global.localStorage, window: global.window };
    let kept;
    beforeEach(() => {
        kept = new Map();
        global.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) };
    });
    afterEach(() => Object.assign(global, original));

    test('U.S. until the reader chooses Metric', () => {
        expect(storedUnits()).toBe('us');
        storeUnits('metric');
        expect(storedUnits()).toBe('metric');
        storeUnits('us');
        expect(storedUnits()).toBe('us');
    });

    test('is the roads switch\'s own choice: same key, same two words kept', () => {
        expect(UNITS_KEY).toBe('unitsSystem');
        storeUnits('metric');
        expect(kept.get('unitsSystem')).toBe('metric');
        storeUnits('us');
        expect(kept.get('unitsSystem')).toBe('imperial');
        const roads = read('../roads/UnitsSystem.js');
        expect(roads).toContain("localStorage.getItem('unitsSystem') === 'metric'");
        expect(roads).toContain("localStorage.setItem('unitsSystem', this.isMetric ? 'metric' : 'imperial')");
    });

    test('anything else in storage is U.S., and so is an unknown word passed in', () => {
        kept.set('unitsSystem', 'kelvin');
        expect(storedUnits()).toBe('us');
        storeUnits('furlongs');
        expect(kept.get('unitsSystem')).toBe('imperial');
    });

    test('a browser that blocks storage starts in U.S. and the switch does not throw', () => {
        const blocked = () => { throw new Error('SecurityError'); };
        global.localStorage = { getItem: blocked, setItem: blocked };
        expect(storedUnits()).toBe('us');
        expect(() => storeUnits('metric')).not.toThrow();
        delete global.localStorage;
        expect(storedUnits()).toBe('us');
        expect(() => storeUnits('metric')).not.toThrow();
    });

    test('a change in another tab, or a page brought back as it was left, is applied', () => {
        const listeners = {};
        global.window = { addEventListener: (type, listener) => { listeners[type] = listener; } };
        const apply = jest.fn();
        watchUnits(apply);
        kept.set('unitsSystem', 'metric');
        listeners.storage({ key: 'somethingElse' });
        expect(apply).not.toHaveBeenCalled();
        listeners.storage({ key: 'unitsSystem' });
        expect(apply).toHaveBeenLastCalledWith('metric');
        listeners.storage({ key: null }); // storage was cleared
        expect(apply).toHaveBeenCalledTimes(2);
        listeners.pageshow({ persisted: false });
        expect(apply).toHaveBeenCalledTimes(2);
        kept.set('unitsSystem', 'imperial');
        listeners.pageshow({ persisted: true });
        expect(apply).toHaveBeenLastCalledWith('us');
    });
});

describe('the switches that share it', () => {
    test.each(['../index_map.js', '../map.js'])('%s starts from the stored choice and keeps a new one', (path) => {
        const source = read(path);
        expect(source).toContain("let useCelsius = storedUnits() === 'metric';");
        expect(source).toContain("storeUnits(useCelsius ? 'metric' : 'us');");
        expect(source).toMatch(/watchUnits\(\(units\) => \{/);
        // The switch is drawn from the choice at the start, not left as the page was written.
        expect(source).toMatch(/classList\.toggle\('active', !useCelsius\)/);
    });

    test('nothing about the choice goes in the address or to the server', () => {
        const source = read('../units.js');
        expect(source).not.toMatch(/fetch\(|location|history|cookie/);
    });
});
