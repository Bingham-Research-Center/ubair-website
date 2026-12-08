import { describe, it, expect } from '@jest/globals';
import {
    clockLabel,
    stampLabel,
    stationTemperature,
    temperatureLabel,
    townTemperatures,
} from '../homepage-current.js';
import { HOME_TOWNS, STATIONS } from '../config.js';
import { MAX_AGE_MINUTES } from '../mapShared.js';
import { toCelsius, toFahrenheit, toMph, relativeHumidityFromDewPoint } from '../met.js';

// The homepage's line of town temperatures (7 Dec 2026): one number per town, from the newest
// observation file. Rows are as the feed delivers them: raw SI with the unit on every row.
const NOW = Date.parse('2026-12-07T20:18:00Z'); // 1:18 PM MST
const ago = (minutes) => new Date(NOW - minutes * 60000).toISOString();
const temp = (stid, value, minutes = 20, units = 'Celsius') => ({ stid, variable: 'air_temp', value, units, date_time: ago(minutes) });

describe('unit helpers', () => {
    it('converts only units it knows', () => {
        expect(toFahrenheit(0, 'Celsius')).toBe(32);
        expect(toCelsius(212, 'Fahrenheit')).toBeCloseTo(100, 6);
        expect(toMph(10, 'm/s')).toBeCloseTo(22.37, 2);
        expect(toFahrenheit(10, 'Rankine')).toBeNull();
        expect(toMph(undefined, 'm/s')).toBeNull();
    });

    it('derives humidity from dew point and refuses missing inputs', () => {
        expect(relativeHumidityFromDewPoint(10, 10)).toBeCloseTo(100, 6);
        expect(relativeHumidityFromDewPoint(2, -1)).toBeCloseTo(80.5, 1);
        expect(relativeHumidityFromDewPoint(undefined, -1)).toBeNull();
    });
});

describe('the towns', () => {
    it('are named by station ID, and every station is one the maps know by name', () => {
        expect(HOME_TOWNS.map((town) => town.name)).toEqual([
            'Duchesne', 'Bluebell', 'Myton', 'Roosevelt', 'Fort Duchesne', 'Vernal', 'Ouray', 'Rangely',
        ]);
        for (const town of HOME_TOWNS) {
            expect(town.stations.length).toBeGreaterThan(0);
            for (const stid of town.stations) expect(Object.hasOwn(STATIONS, stid)).toBe(true);
        }
        // No station speaks for two towns.
        const all = HOME_TOWNS.flatMap((town) => town.stations);
        expect(new Set(all).size).toBe(all.length);
    });
});

describe('one station\'s temperature', () => {
    it('converts from the unit the row states, and takes the newer of two readings', () => {
        expect(stationTemperature([temp('KVEL', 0)], 'KVEL', NOW)).toEqual({ tempF: 32, time: ago(20) });
        expect(stationTemperature([temp('KVEL', -5, 80), temp('KVEL', 0, 20)], 'KVEL', NOW).tempF).toBe(32);
        expect(stationTemperature([temp('KVEL', 14, 20, 'Fahrenheit')], 'KVEL', NOW).tempF).toBe(14);
    });

    it('shows nothing rather than a wrong number', () => {
        // A unit it does not know, no time, another station's row, another variable.
        expect(stationTemperature([temp('KVEL', 500, 20, 'Rankine')], 'KVEL', NOW)).toBeNull();
        expect(stationTemperature([{ ...temp('KVEL', 0), date_time: null }], 'KVEL', NOW)).toBeNull();
        expect(stationTemperature([temp('QV4', 0)], 'KVEL', NOW)).toBeNull();
        expect(stationTemperature([{ ...temp('KVEL', 0), variable: 'dew_point_temperature' }], 'KVEL', NOW)).toBeNull();
        expect(stationTemperature(null, 'KVEL', NOW)).toBeNull();
    });

    it('is not "now" past the age the map uses, nor from the future', () => {
        const limit = MAX_AGE_MINUTES.default;
        expect(stationTemperature([temp('KVEL', 0, limit - 1)], 'KVEL', NOW)).not.toBeNull();
        expect(stationTemperature([temp('KVEL', 0, limit + 1)], 'KVEL', NOW)).toBeNull();
        expect(stationTemperature([temp('KVEL', 0, -5)], 'KVEL', NOW)).not.toBeNull();
        expect(stationTemperature([temp('KVEL', 0, -60)], 'KVEL', NOW)).toBeNull();
    });
});

describe('the strip', () => {
    const towns = [
        { name: 'Roosevelt', stations: ['K74V', 'QRS'] },
        { name: 'Vernal', stations: ['KVEL', 'QV4'] },
        { name: 'Ouray', stations: ['A1622'] },
    ];

    it('one entry per town, in the order listed, from the first station with a current reading', () => {
        const rows = [temp('KVEL', 0, 23), temp('QV4', -1, 78), temp('QRS', -1.25, 78), temp('A1622', -2.1, 78)];
        expect(townTemperatures(rows, NOW, towns).map((r) => `${r.town} ${r.stid} ${temperatureLabel(r.tempF)}`)).toEqual([
            'Roosevelt QRS 30°',   // the airport is silent, so the monitor speaks for the town
            'Vernal KVEL 32°',
            'Ouray A1622 28°',
        ]);
    });

    it('names the station behind each number, by the map\'s own name for it', () => {
        expect(townTemperatures([temp('KVEL', 0)], NOW, towns)[0]).toMatchObject({ town: 'Vernal', stid: 'KVEL', station: 'Vernal airport' });
    });

    it('leaves out a town with no current reading: no dash, no stand-in from another town', () => {
        const rows = [temp('KVEL', 0, 23), temp('A1622', -2, 400)];
        expect(townTemperatures(rows, NOW, towns).map((r) => r.town)).toEqual(['Vernal']);
        expect(townTemperatures([], NOW, towns)).toEqual([]);
    });

    it('rounds to whole degrees and never shows a number it does not have', () => {
        expect(temperatureLabel(31.6)).toBe('32°');
        expect(temperatureLabel(-0.4)).toMatch(/^-?0°$/);
        expect(temperatureLabel(null)).toBe('--');
    });
});

describe('the stamp', () => {
    it('gives the oldest and newest reading on show, in Mountain time', () => {
        expect(clockLabel('2026-12-07T19:55:00Z')).toBe('12:55 PM MST');
        const readings = [{ time: ago(78) }, { time: ago(18) }, { time: ago(23) }];
        expect(stampLabel(readings)).toBe('Air temperature in °F, observed 12:00 to 1:00 PM MST.');
        expect(stampLabel([{ time: ago(18) }, { time: ago(18) }])).toBe('Air temperature in °F, observed 1:00 PM MST.');
    });

    it('keeps AM and PM apart across noon, and follows daylight time', () => {
        expect(stampLabel([{ time: '2026-12-07T18:40:00Z' }, { time: '2026-12-07T19:20:00Z' }]))
            .toBe('Air temperature in °F, observed 11:40 AM to 12:20 PM MST.');
        expect(stampLabel([{ time: '2026-07-07T19:20:00Z' }])).toBe('Air temperature in °F, observed 1:20 PM MDT.');
    });

    it('says so when no town has a current reading', () => {
        expect(stampLabel([])).toBe('No current temperature from the Basin’s stations.');
    });
});
