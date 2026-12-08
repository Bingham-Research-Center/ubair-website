import { describe, it, expect } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chanceOpacity, hrrrAt, nbmAt, refsAt, runDelayed, stepsAhead } from '../flightGuidance.js';

// The NBM fixture is the 18Z run of 8 Dec 2026, read from NOAA's own NBH and NBS bulletins for
// the four airports and written in the shape the manifest pins (nbm_airports). The REFS and
// HRRR files below are made up: no producer sends them yet.
const here = path.dirname(fileURLToPath(import.meta.url));
const nbmDoc = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/forecast_nbm_airports_20261208_1800Z.json'), 'utf8'));
const at = (iso) => Date.parse(iso);

describe('NBM', () => {
    const vernal = nbmAt(nbmDoc, 'KVEL');

    it('reads the bulletin\'s chances, hourly then 3-hourly', () => {
        expect(vernal.init).toBe('2026-12-08T18:00:00Z');
        expect(vernal.steps[0]).toEqual({
            t: at('2026-12-08T19:00:00Z'), span: 1,
            chance: { cig_mvfr: 58, cig_ifr: 5, cig_lifr: 0, vis_mvfr: 0, vis_ifr: 0, vis_lifr: 0 },
        });
        expect(vernal.steps.filter((step) => step.span === 1)).toHaveLength(25);
        const later = vernal.steps.filter((step) => step.span === 3);
        expect(later[0].t).toBe(at('2026-12-09T21:00:00Z'));
        // Past 25 hours NBM gives the IFR thresholds alone.
        expect(Object.keys(later[0].chance)).toEqual(['cig_ifr', 'vis_ifr']);
    });

    it('has every airport the bulletin has, and nothing for one it has not', () => {
        expect(['K74V', 'K4V0', 'KU69'].map((id) => nbmAt(nbmDoc, id).steps.length)).toEqual([25, 25, 25]);
        expect(nbmAt(nbmDoc, 'KSLC')).toBeNull();
        expect(nbmAt(null, 'KVEL')).toBeNull();
    });

    it('keeps a blank or impossible value as not known, never as 0', () => {
        const doc = structuredClone(nbmDoc);
        doc.airports[0].hourly.chance_pct.cig_mvfr[0] = null;
        doc.airports[0].hourly.chance_pct.cig_ifr[0] = 140;
        const first = nbmAt(doc, 'KVEL').steps[0];
        expect(first.chance.cig_mvfr).toBeNull();
        expect(first.chance.cig_ifr).toBeNull();
    });

    it('is delayed when its run is over three hours old', () => {
        expect(runDelayed(vernal.init, at('2026-12-08T20:30:00Z'), 3)).toBe(false);
        expect(runDelayed(vernal.init, at('2026-12-08T21:30:00Z'), 3)).toBe(true);
        expect(runDelayed('not a time', at('2026-12-08T20:30:00Z'), 3)).toBe(true);
    });

    it('drops the hours already past', () => {
        const ahead = stepsAhead(vernal.steps, at('2026-12-08T20:40:00Z'));
        expect(new Date(ahead[0].t).toISOString()).toBe('2026-12-08T21:00:00.000Z');
    });
});

describe('REFS', () => {
    const doc = {
        model: 'refs', product: 'airport_flight_members', init_time: '2026-12-08T12:00:00Z',
        airports: [{
            id: 'KVEL',
            valid_times: ['2026-12-08T19:00:00Z', '2026-12-08T20:00:00Z', '2026-12-08T21:00:00Z'],
            members: [14, 14, null],
            count: { cig_mvfr: [9, 15, 3], vis_ifr: [0, 1.5, 0] },
        }],
    };

    it('reads a count of members, and drops one above its members or not whole', () => {
        const steps = refsAt(doc, 'KVEL').steps;
        expect(steps[0]).toMatchObject({ members: 14, count: { cig_mvfr: 9, vis_ifr: 0 } });
        expect(steps[1].count).toEqual({ cig_mvfr: null, vis_ifr: null });
        expect(steps[2]).toMatchObject({ members: null, count: { cig_mvfr: null } });
        expect(refsAt(doc, 'K74V')).toBeNull();
    });
});

describe('HRRR', () => {
    const payload = {
        model: 'hrrr_subh', product: 'aviation_crosswind', airport: 'KVEL', init_time: '2026-12-08T17:00:00Z',
        valid_times: ['2026-12-08T19:00:00Z', '2026-12-08T19:15:00Z', '2026-12-08T20:00:00Z', '2026-12-08T21:00:00Z'],
        series: { ceiling_ft_agl: [2400, 2300, 'none', null], visibility_sm: [10, 10, 2.5, 10] },
    };

    it('reads the run\'s ceiling and visibility at whole hours, and says yes or no for each threshold', () => {
        const steps = hrrrAt(payload).steps;
        expect(steps.map((step) => step.ceiling)).toEqual([2400, 'none', null]);
        expect(steps[0].meets).toMatchObject({ cig_mvfr: true, cig_ifr: false, vis_mvfr: false });
        expect(steps[1].meets).toMatchObject({ cig_mvfr: false, vis_ifr: true, vis_lifr: false });
        expect(steps[2].meets.cig_mvfr).toBeNull();
    });

    it('is nothing for a file with neither series, as every crosswind file was before 2.12.0', () => {
        expect(hrrrAt({ ...payload, series: { wind_speed_kt: [1] } })).toBeNull();
    });
});

describe('shading', () => {
    it('leaves 0 and not known unshaded, and runs from faint to full', () => {
        expect(chanceOpacity(0)).toBe(0);
        expect(chanceOpacity(null)).toBe(0);
        expect(chanceOpacity(1)).toBeCloseTo(0.149, 3);
        expect(chanceOpacity(100)).toBe(1);
    });
});
