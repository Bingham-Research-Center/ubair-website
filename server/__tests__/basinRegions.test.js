/**
 * Tests for the shared Uinta Basin geographic extents.
 *
 * The fixture is the real UDOT get/weatherstations payload reduced to
 * [id, lat, lon, name], captured 2026-08-11, for every station inside
 * ROAD_SERVICE_AREA. No network access.
 */

import { describe, it, expect } from '@jest/globals';
import {
    BASIN_FLOOR,
    BASIN_PROPER,
    ROAD_SERVICE_AREA,
    inBox,
    regionFor
} from '../geo/basinRegions.js';

const SERVICE_AREA_STATIONS = [
    [1650066, 40.6529, -111.4569, 'US-40 @ Mayflower'],
    [1650070, 39.6934, -110.8627, 'US-6 @ Helper'],
    [1650074, 40.3033, -111.2578, 'US-40 @ Daniels Summit'],
    [1650088, 40.20525, -110.77125, 'US-40 @ MP 66 Fruitland'],
    [1650095, 39.614327, -111.177347, 'Monument Peak'],
    [1650104, 40.8539, -109.46205, 'US-191 @ MP 386 Willie Spring'],
    [1650105, 40.84185, -109.64705, 'SR-44 @ MP 9 Moose Pond'],
    [1650114, 40.6253, -111.4968, 'SR-224 @ MP 3 Ontario Mine'],
    [1650127, 40.4204, -109.67016, 'SR-121 @ MP 31.5 East Lapoint'],
    [1650129, 40.358, -110.3876, 'SR-87 @ MP 16 Mountain Home'],
    [1650138, 40.732, -111.4983, 'I-80 @ Silver Ck Jct'],
    [1650140, 40.557, -111.135, 'SR-35 @ Wolf Creek'],
    [1650144, 39.8857, -110.7479, 'US-191 @ Indian Canyon Summit'],
    [1650145, 40.6338, -111.3849, 'SR-248'],
    [1650147, 39.989, -111.37, 'US-6 @ Red Narrows'],
    [1650148, 40.5636, -111.4288, 'US-40 @ Heber'],
    [1650149, 40.173, -110.493, 'US-40 @ MP 81.5 Starvation'],
    [1650152, 40.81295, -111.40141, 'I-80 @ MP 155.5 Wanship'],
    [1650155, 40.4872, -111.0344, 'SR-35 @ Wolf Creek Pass'],
    [1650170, 40.2418, -111.1771, 'US-40 @ MP 41 Co-Op Creek'],
    [1650171, 40.41635, -109.58215, 'US-40 @ MP 140 Asphalt Ridge'],
    [1650172, 40.724, -109.4688, 'US-191 @ MP 377 Bassett Spring'],
    [1650173, 40.9918, -109.8445, 'SR-43 @ MP 0.5 West Stateline'],
    [1650175, 40.7749, -111.4678, 'I-80 @ MP 151 Tollgate Canyon'],
    [1650178, 39.75715, -110.91698, 'US-6 @ Bear BS Tripod'],
    [1650181, 39.716, -111.4708, 'US-89 @ MP 290 Hilltop'],
    [1650199, 39.636, -111.329, 'SR-31 @ Skyline'],
    [1650200, 39.928, -111.083, 'US-6 @ Soldier Summit'],
    [1650209, 40.69837, -111.28088, 'SR-32 @ MP 16.5 Marion'],
    [1650210, 39.526, -110.5744, 'US-6 @ MP 256 SR-123'],
    [1650212, 40.64125, -109.4859, 'US-191 @ MP 369 Windy Point'],
    [1650220, 40.91775, -111.40721, 'I-80 @ MP 163 Coalville'],
    [1650227, 40.6872, -110.9045, 'SR-150 @ Bald Mountain Pass'],
    [1650233, 40.4558, -111.4707, 'US-189 @ Charleston'],
    [1650246, 40.19943, -110.06792, 'US-40 @ MP 105 Myton'],
    [1650256, 40.66786, -111.49192, 'SR-248 @ MP 1 Comstock Dr.'],
    [1659256, 40.73, -111.49705, 'US-40 @ Silver Creek Bridge'],
    [1779995, 39.67925, -111.2219, 'SR-264 @ MP 11 Eccles Summit']
];

const idsWithRegion = region => SERVICE_AREA_STATIONS
    .filter(([, lat, lon]) => regionFor(lat, lon) === region)
    .map(([id]) => id);

describe('basin extents', () => {
    const nested = (inner, outer) =>
        inner.north <= outer.north && inner.south >= outer.south &&
        inner.east <= outer.east && inner.west >= outer.west;

    it('nests floor inside proper inside the service area', () => {
        expect(nested(BASIN_FLOOR, BASIN_PROPER)).toBe(true);
        expect(nested(BASIN_PROPER, ROAD_SERVICE_AREA)).toBe(true);
    });
});

describe('inBox', () => {
    it('accepts numeric and string coordinates alike', () => {
        expect(inBox(40.199, -110.068, BASIN_FLOOR)).toBe(true);
        expect(inBox('40.199', '-110.068', BASIN_FLOOR)).toBe(true);
    });

    it('includes points exactly on an edge', () => {
        expect(inBox(BASIN_FLOOR.north, BASIN_FLOOR.west, BASIN_FLOOR)).toBe(true);
        expect(inBox(BASIN_FLOOR.south, BASIN_FLOOR.east, BASIN_FLOOR)).toBe(true);
    });

    it('rejects unusable coordinates instead of throwing', () => {
        for (const bad of [null, undefined, '', 'n/a', NaN, Infinity]) {
            expect(inBox(bad, -110.068, ROAD_SERVICE_AREA)).toBe(false);
            expect(inBox(40.199, bad, ROAD_SERVICE_AREA)).toBe(false);
        }
        expect(inBox(0, 0, ROAD_SERVICE_AREA)).toBe(false);
    });
});

describe('regionFor', () => {
    it('returns the most specific tier', () => {
        expect(regionFor(40.199, -110.068)).toBe('floor');   // Myton
        expect(regionFor(40.20525, -110.77125)).toBe('basin'); // Fruitland, west of the floor
        expect(regionFor(40.3033, -111.2578)).toBe('approach'); // Daniels Summit
        expect(regionFor(40.91775, -111.40721)).toBe('approach'); // I-80 @ Coalville
    });

    it('returns null outside the service area', () => {
        expect(regionFor(40.589, -111.645)).toBeNull();   // Alta
        expect(regionFor(40.6371, -111.905)).toBeNull();  // I-15 @ 6200 S
        expect(regionFor(37.1, -113.5)).toBeNull();       // St George
        expect(regionFor(null, null)).toBeNull();
    });
});

describe('UDOT weather stations by region', () => {
    it('tags every station in the service area', () => {
        expect(SERVICE_AREA_STATIONS).toHaveLength(38);
        for (const [, lat, lon] of SERVICE_AREA_STATIONS) {
            expect(regionFor(lat, lon)).not.toBeNull();
        }
    });

    it('puts exactly the five basin-floor stations on the floor', () => {
        expect(idsWithRegion('floor')).toEqual([
            1650127, // SR-121 @ MP 31.5 East Lapoint
            1650129, // SR-87 @ MP 16 Mountain Home
            1650149, // US-40 @ MP 81.5 Starvation
            1650171, // US-40 @ MP 140 Asphalt Ridge
            1650246  // US-40 @ MP 105 Myton
        ]);
    });

    it('keeps the Wasatch Back and US-6 stations out of the basin', () => {
        const notBasin = ['US-40 @ Mayflower', 'US-6 @ Helper', 'US-40 @ Daniels Summit',
            'US-6 @ Soldier Summit', 'SR-31 @ Skyline', 'I-80 @ MP 163 Coalville'];
        for (const name of notBasin) {
            const [, lat, lon] = SERVICE_AREA_STATIONS.find(s => s[3] === name);
            expect(regionFor(lat, lon)).toBe('approach');
        }
    });

    // BASIN_PROPER is a rectangle standing in for two non-rectangular counties.
    // These three sit near the Uinta crest and would drop out under a real
    // county polygon; the test pins the known over-inclusion so it stays visible.
    it('over-includes three crest stations, as documented', () => {
        const overIncluded = ['SR-44 @ MP 9 Moose Pond', 'SR-35 @ Wolf Creek Pass',
            'SR-150 @ Bald Mountain Pass'];
        for (const name of overIncluded) {
            const [, lat, lon] = SERVICE_AREA_STATIONS.find(s => s[3] === name);
            expect(regionFor(lat, lon)).toBe('basin');
        }
        expect(idsWithRegion('basin')).toHaveLength(7);
        expect(idsWithRegion('approach')).toHaveLength(26);
    });
});
