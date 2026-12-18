import fs from 'node:fs';
import vm from 'node:vm';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';

// What a UDOT road weather station's report becomes (#483). The rule knew ice, snow, wet and
// dry. UDOT also sends "Slushy" and "Damp", and those stations were grey, "No Data". The
// fixture is the 32 stations as UDOT sent them on the evening of 4 Dec 2026.

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

const STATIONS = JSON.parse(fs.readFileSync(new URL('./fixtures/udot_stations_20261204.json', import.meta.url), 'utf8'));
const named = (name) => STATIONS.find((station) => station.name === name);

// A station under the names UDOT's feed gives its fields.
const asUdotSends = (station, index = 0) => ({
    Id: index + 1, StationName: station.name, Latitude: station.lat, Longitude: station.lng,
    SurfaceStatus: station.surfaceStatus, SurfaceTemp: station.surfaceTemp, AirTemperature: station.airTemperature,
    Precipitation: station.precipitation, WindSpeedAvg: station.windSpeedAvg, WindSpeedGust: station.windSpeedGust,
    LastUpdated: Math.floor(Date.now() / 1000),
});

let service;
const colourOf = (station) => service.determineStationCondition(asUdotSends(station)).condition;

beforeEach(async () => {
    jest.resetModules();
    fetch.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { default: RoadWeatherService } = await import('../roadWeatherService.js');
    service = new RoadWeatherService({ getCachedResults: () => [] });
});

afterEach(() => jest.restoreAllMocks());

describe('the stations of 4 Dec', () => {
    it('every surface word UDOT sent has a colour, or is grey on purpose', () => {
        const colours = {};
        for (const station of STATIONS) {
            (colours[station.surfaceStatus ?? 'not reported'] ??= new Set()).add(colourOf(station));
        }
        expect(Object.fromEntries(Object.entries(colours).map(([word, set]) => [word, [...set].sort()]))).toEqual({
            Wet: ['red', 'yellow'],
            Snow: ['red'],
            Slushy: ['red'],
            Damp: ['yellow'],
            Dry: ['green'],
            'not reported': ['gray'],
        });
    });

    it('slush at or below 32 °F is red (#503); damp reads "use caution", with the word UDOT used', () => {
        // Both slushy stations of 4 Dec were below freezing: 28.2 °F and 29.1 °F.
        expect(service.determineStationCondition(asUdotSends(named('US-40 @ MP 66 Fruitland'))))
            .toEqual({ condition: 'red', status: 'Freezing Slush', reason: 'Slush on road surface at or below 32 °F' });
        expect(service.determineStationCondition(asUdotSends(named('US-191 @ MP 386 Willie Spring'))))
            .toEqual({ condition: 'red', status: 'Freezing Slush', reason: 'Slush on road surface at or below 32 °F' });
        expect(service.determineStationCondition(asUdotSends(named('US-40 @ MP 105 Myton'))))
            .toEqual({ condition: 'yellow', status: 'Damp Surface', reason: 'Damp road surface' });
    });

    it('is grey only where no pavement was reported: 8 stations, where it was 13', () => {
        const grey = STATIONS.filter((station) => colourOf(station) === 'gray');
        expect(grey).toHaveLength(8);
        expect(grey.every((station) => station.surfaceStatus === null)).toBe(true);
    });

    it('agrees with the page\'s Road Surface card on every station', () => {
        const context = vm.createContext({});
        vm.runInContext(fs.readFileSync(new URL('../../public/js/roads/ConditionCards.js', import.meta.url), 'utf8'), context);
        const card = vm.runInContext('getSurfaceReport', context);
        for (const station of STATIONS) {
            expect([station.name, card(station).level ?? 'gray']).toEqual([station.name, colourOf(station)]);
        }
    });

    it('reaches the page: the feed\'s Fruitland station is red, not grey', async () => {
        fetch.mockResolvedValue({ ok: true, json: async () => STATIONS.map(asUdotSends) });
        const stations = await service.fetchUDOTWeatherStations();
        expect(stations).toHaveLength(32);
        expect(stations.find((station) => station.name === 'US-40 @ MP 66 Fruitland')).toMatchObject({
            surfaceStatus: 'Slushy', condition: { condition: 'red', status: 'Freezing Slush' },
        });
    });
});

describe('a pavement temperature of 0 °F', () => {
    it.each([
        ['Wet', '0', 'red', 'Freezing Wet'],
        ['Wet', 0, 'red', 'Freezing Wet'],
        ['Snow', '0', 'red', 'Snow/Ice Risk'],
        ['Wet', '-4.2', 'red', 'Freezing Wet'],
        ['Wet', '32', 'red', 'Freezing Wet'],
        ['Wet', '32.1', 'yellow', 'Wet Surface'],
        ['Wet', null, 'yellow', 'Wet Surface'],
        ['Wet', '', 'yellow', 'Wet Surface'],
        ['Snow', null, 'yellow', 'Snow Present'],
        ['Slushy', '28.2', 'red', 'Freezing Slush'],
        ['Slushy', '32', 'red', 'Freezing Slush'],
        ['Slushy', '0', 'red', 'Freezing Slush'],
        ['Slushy', '32.1', 'yellow', 'Slushy Surface'],
        ['Slushy', null, 'yellow', 'Slushy Surface'],
        ['Damp', '20', 'yellow', 'Damp Surface'],
    ])('%s at %j is %s (%s)', (SurfaceStatus, SurfaceTemp, condition, status) => {
        expect(service.determineStationCondition({ SurfaceStatus, SurfaceTemp })).toMatchObject({ condition, status });
    });
});
