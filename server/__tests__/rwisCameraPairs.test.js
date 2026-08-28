/**
 * Tests for RWIS-mast camera pairing.
 *
 * Fixtures are the real UDOT camera and weather-station payloads for the Uinta
 * Basin, reduced to the processed shape roadWeatherService produces, captured
 * 2026-08-11. No network access.
 */

import { describe, it, expect } from '@jest/globals';
import { resolveMastPairs, MAX_MAST_OFFSET_MI } from '../geo/rwisCameraPairs.js';
import { haversineMiles } from '../geo/distance.js';

const BASIN_STATIONS = [
    { id: 1650088, name: 'US-40 @ MP 66 Fruitland', lat: 40.20525, lng: -110.77125, region: 'basin' },
    { id: 1650104, name: 'US-191 @ MP 386 Willie Spring', lat: 40.8539, lng: -109.46205, region: 'basin' },
    { id: 1650105, name: 'SR-44 @ MP 9 Moose Pond', lat: 40.84185, lng: -109.64705, region: 'basin' },
    { id: 1650127, name: 'SR-121 @ MP 31.5 East Lapoint', lat: 40.4204, lng: -109.67016, region: 'floor' },
    { id: 1650129, name: 'SR-87 @ MP 16 Mountain Home', lat: 40.358, lng: -110.3876, region: 'floor' },
    { id: 1650149, name: 'US-40 @ MP 81.5 Starvation', lat: 40.173, lng: -110.493, region: 'floor' },
    { id: 1650155, name: 'SR-35 @ Wolf Creek Pass', lat: 40.4872, lng: -111.0344, region: 'basin' },
    { id: 1650171, name: 'US-40 @ MP 140 Asphalt Ridge', lat: 40.41635, lng: -109.58215, region: 'floor' },
    { id: 1650172, name: 'US-191 @ MP 377 Bassett Spring', lat: 40.724, lng: -109.4688, region: 'basin' },
    { id: 1650212, name: 'US-191 @ MP 369 Windy Point', lat: 40.64125, lng: -109.4859, region: 'basin' },
    { id: 1650227, name: 'SR-150 @ Bald Mountain Pass', lat: 40.6872, lng: -110.9045, region: 'basin' },
    { id: 1650246, name: 'US-40 @ MP 105 Myton', lat: 40.19943, lng: -110.06792, region: 'floor' }
];

const view = id => [{ url: `https://udot.example/${id}`, status: 'Enabled', description: '' }];

const BASIN_MAST_CAMERAS = [
    { id: 138493, name: 'US-40 RWIS EB @ Starvation Reservoir / MP 81.5, DU', roadway: 'Unknown', lat: 40.17259, lng: -110.493, region: 'floor', views: view(138493) },
    { id: 140249, name: 'SR-150 RWIS EB @ Bald Mountain Pass / MP 29.2, SU', roadway: 'Unknown', lat: 40.68686, lng: -110.90301, region: 'basin', views: view(140249) },
    { id: 140690, name: 'US-191 RWIS NB @ Willie Spring / MP 385.94, DG', roadway: 'US 191', lat: 40.8539, lng: -109.46205, region: 'basin', views: view(140690) },
    { id: 140963, name: 'SR-44 RWIS EB @ Moose Pond / MP 9.5, DG', roadway: 'SR 44', lat: 40.84185, lng: -109.64705, region: 'basin', views: view(140963) },
    { id: 141095, name: 'US-40 RWIS EB @ Fruitland / MP 66, DU', roadway: 'US 40', lat: 40.20525, lng: -110.7714, region: 'basin', views: view(141095) },
    { id: 141098, name: 'US-191 RWIS NB @ Bassett Spring / MP 376.75, UN', roadway: 'US 191', lat: 40.724, lng: -109.4688, region: 'basin', views: view(141098) },
    { id: 141220, name: 'US-191 RWIS SB @ Windy Point / MP 369.25, UN', roadway: 'US 191', lat: 40.64125, lng: -109.4859, region: 'basin', views: view(141220) },
    { id: 141484, name: 'SR-87 RWIS WB @ Mountain Home/MP 15.6, DU', roadway: 'SR 87', lat: 40.35795, lng: -110.38781, region: 'floor', views: view(141484) },
    { id: 141832, name: 'US-40 RWIS EB @ Asphalt Ridge / MP 140.1, UN', roadway: 'US 40', lat: 40.41636, lng: -109.58223, region: 'floor', views: view(141832) },
    { id: 141999, name: 'US-40 RWIS WB @ Myton / MP 105.3, MYT', roadway: 'US 40', lat: 40.19943, lng: -110.06792, region: 'floor', views: view(141999) },
    { id: 142529, name: 'SR-121 RWIS EB @ East Lapoint / MP 31.45, UN', roadway: 'SR 121', lat: 40.4203, lng: -109.67016, region: 'floor', views: view(142529) },
    { id: 142751, name: 'SR-35 RWIS EB @ Wolf Creek Pass / MP 19.33, WA', roadway: 'Unknown', lat: 40.4872, lng: -111.0344, region: 'basin', views: view(142751) }
];

// Ordinary basin cameras that happen to be nearby but are not on a mast.
const BASIN_OTHER_CAMERAS = [
    { id: 136352, name: 'Main St / US-40 @ 100 S / MP 143.4, VNL', roadway: 'US 40', lat: 40.45404, lng: -109.5455, region: 'floor', views: view(136352) },
    { id: 138527, name: 'SR-45 @ Milepost 15.55, UN', roadway: 'SR 45', lat: 40.142, lng: -109.27873, region: 'floor', views: view(138527) },
    { id: 140242, name: '200 N / SR-121 @ 300 W, RSV', roadway: 'SR 121', lat: 40.30221, lng: -109.99724, region: 'floor', views: view(140242) },
    { id: 140243, name: 'US-40 @ Gray Mountain Canal / MP 95.92, DU', roadway: 'US 40', lat: 40.15279, lng: -110.23552, region: 'floor', views: view(140243) }
];

const ALL_CAMERAS = [...BASIN_MAST_CAMERAS, ...BASIN_OTHER_CAMERAS];

describe('resolveMastPairs on the basin fixture', () => {
    const pairs = resolveMastPairs(ALL_CAMERAS, BASIN_STATIONS);

    it('pairs every one of the 12 basin stations', () => {
        expect(pairs).toHaveLength(12);
        expect(pairs.map(p => p.stationId).sort()).toEqual(BASIN_STATIONS.map(s => s.id).sort());
    });

    it('covers all 5 basin-floor stations', () => {
        expect(pairs.filter(p => p.region === 'floor')).toHaveLength(5);
        expect(pairs.filter(p => p.region === 'basin')).toHaveLength(7);
    });

    it('gives each station exactly one mast camera', () => {
        for (const pair of pairs) expect(pair.cameras).toHaveLength(1);
    });

    it('keeps every offset inside the mast threshold', () => {
        for (const pair of pairs) {
            expect(pair.offsetMiles).toBeLessThanOrEqual(MAX_MAST_OFFSET_MI);
        }
        expect(Math.max(...pairs.map(p => p.offsetMiles))).toBeLessThanOrEqual(0.08);
    });

    it('matches each station to the camera naming that station', () => {
        const byId = new Map(pairs.map(p => [p.stationId, p]));
        // "US-40 @ MP 105 Myton" should get the Myton mast camera, not a neighbour
        expect(byId.get(1650246).cameras[0].id).toBe(141999);
        expect(byId.get(1650149).cameras[0].id).toBe(138493);
        expect(byId.get(1650171).cameras[0].id).toBe(141832);
    });

    it('carries through the camera views the ML pipeline needs', () => {
        for (const pair of pairs) {
            expect(pair.cameras[0].views.length).toBeGreaterThan(0);
            expect(pair.cameras[0].views[0].url).toMatch(/^https:/);
        }
    });

    it('ignores ordinary basin cameras entirely', () => {
        const pairedIds = pairs.flatMap(p => p.cameras.map(c => c.id));
        for (const camera of BASIN_OTHER_CAMERAS) {
            expect(pairedIds).not.toContain(camera.id);
        }
    });
});

describe('resolveMastPairs rejection rules', () => {
    const myton = BASIN_STATIONS.find(s => s.id === 1650246);

    it('rejects an RWIS-named camera that is too far from the mast', () => {
        // ~0.9 mi due north of Myton, which is what the one statewide straggler looks like
        const far = { id: 999001, name: 'US-40 RWIS @ Somewhere', lat: myton.lat + 0.01302, lng: myton.lng, views: [] };
        expect(haversineMiles(myton.lat, myton.lng, far.lat, far.lng)).toBeGreaterThan(0.8);
        expect(resolveMastPairs([far], [myton])).toEqual([]);
    });

    it('rejects a camera sitting on the mast that is not named RWIS', () => {
        const unnamed = { id: 999002, name: 'US-40 @ MP 105.3, MYT', lat: myton.lat, lng: myton.lng, views: [] };
        expect(resolveMastPairs([unnamed], [myton])).toEqual([]);
    });

    it('does not match on RWIS appearing inside a longer word', () => {
        const bogus = { id: 999003, name: 'US-40 @ RWISHBONE Ridge', lat: myton.lat, lng: myton.lng, views: [] };
        expect(resolveMastPairs([bogus], [myton])).toEqual([]);
    });

    it('returns an empty list rather than throwing on empty input', () => {
        expect(resolveMastPairs([], [])).toEqual([]);
        expect(resolveMastPairs()).toEqual([]);
    });

    it('skips stations with unusable coordinates', () => {
        const broken = { id: 999004, name: 'Broken', lat: null, lng: null, region: null };
        expect(resolveMastPairs(BASIN_MAST_CAMERAS, [broken])).toEqual([]);
    });
});

describe('resolveMastPairs with more than one mast camera', () => {
    // Statewide, station 1650071 carries "Portable RWIS 2" and "Portable RWIS 3".
    const station = { id: 1650071, name: 'Portable RWIS Site', lat: 40.5, lng: -110.5, region: 'basin' };
    const nearer = { id: 999101, name: 'Portable RWIS 2', lat: 40.5, lng: -110.5, views: [] };
    const farther = { id: 999102, name: 'Portable RWIS 3', lat: 40.5015, lng: -110.5, views: [] };

    it('returns one pair holding both cameras, nearest first', () => {
        const pairs = resolveMastPairs([farther, nearer], [station]);
        expect(pairs).toHaveLength(1);
        expect(pairs[0].cameras.map(c => c.id)).toEqual([999101, 999102]);
        expect(pairs[0].offsetMiles).toBe(0);
    });
});
