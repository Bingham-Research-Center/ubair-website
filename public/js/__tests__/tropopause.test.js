import { describe, it, expect } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    TROPOPAUSE_PREFIX,
    STALE_AFTER_HOURS,
    INGREDIENT_LABELS,
    SHADES,
    shadeOf,
    tropopauseView,
    tropopauseNotice,
    tropopauseStamp,
    kmLabel,
    flightLevel,
    hexPath,
    likeliestAt,
    nearestWithin,
    countLabel,
    slotSentence,
    slotLabel,
    HEXES_FROM_PX,
    analysisSentence,
    synopticTicks,
} from '../tropopause.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const FIXTURE_NAME = 'aircraft_tropopause_kvel_20261207_1800Z.json';
// A real file as the ADS-B hub's exporter writes it (brc-adsb-buffer, adsb_buffer/ops/website.py):
// the analysis valid 2026-12-07 18Z, from 72 hours of aircraft within 350 km of KVEL.
const fixture = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', FIXTURE_NAME), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, 'DATA_MANIFEST.json'), 'utf8'));

const HOUR = 3600 * 1000;
const VALID = Date.parse('2026-12-07T18:00:00Z');
const view = tropopauseView(fixture);

describe('the file', () => {
    const product = manifest.dataTypes.aircraft.products.tropopause_kvel;

    it('is declared in the manifest before any producer sends it', () => {
        expect(product.filename.example).toBe(FIXTURE_NAME);
        const claim = new RegExp(`^${product.filename.pattern.replace('YYYYMMDD_HHMMZ', '\\d{8}_\\d{4}Z').replace('.', '\\.')}$`);
        expect(claim.test(FIXTURE_NAME)).toBe(true);
        expect(FIXTURE_NAME.startsWith(TROPOPAUSE_PREFIX)).toBe(true);
        // Six-hourly since the hub's cron began (8 Dec 2026, manifest 2.11.2). Its own four
        // lines fit no one expression; this one has their interval, which is all the
        // freshness check reads.
        expect(product.schedule.frequency).toBe('30 0,6,12,18 * * *');
    });

    it('has every field the schema requires, and the page reads no other', () => {
        for (const key of product.schema.required) expect(fixture).toHaveProperty(key);
        const rowSchema = product.schema.properties.hexes.properties.rows.items;
        for (const row of fixture.hexes.rows) {
            for (const key of rowSchema.required) expect(row).toHaveProperty(key);
        }
        expect(fixture.product).toBe(product.schema.properties.product.enum[0]);
        expect(fixture.ingredients.order).toEqual(product.schema.properties.ingredients.properties.order.items.enum);
        expect(Object.keys(INGREDIENT_LABELS)).toEqual(fixture.ingredients.order);
    });

    it('carries no grade and no sentence about a fold: lamps and a count are all the page shows', () => {
        const text = JSON.stringify(fixture);
        expect(text).not.toMatch(/potential|moderate|likelihood|"high"|"low"/i);
        expect(Object.keys(product.schema.properties)).not.toContain('potential');
    });
});

describe('tropopauseView', () => {
    it('lays out the real file: 16 rows of hexes over 72 hours', () => {
        expect(view.validMs).toBe(VALID);
        expect(view.startMs).toBe(VALID - 72 * HOUR);
        expect([view.rowM, view.columnMs]).toEqual([500, 1.5 * HOUR]);
        expect(view.rows.map((row) => row.heightM)).toEqual(Array.from({ length: 16 }, (_, i) => 6500 + 500 * i));
        expect(view.rows[0].edge).toBe('floor');
        expect(view.rows.at(-1).edge).toBe('ceiling');
        expect(view.rows.slice(1, -1).every((row) => row.edge === null)).toBe(true);
        // Every other row is shifted by half a column: 47 hexes, then 46.
        const even = view.rows.find((row) => row.heightM === 10000);
        const odd = view.rows.find((row) => row.heightM === 10500);
        expect([even.cells.length, odd.cells.length]).toEqual([47, 46]);
        expect(even.cells[0].t).toBe(VALID - 70.5 * HOUR);
        expect(odd.cells[0].t).toBe(VALID - 69.75 * HOUR);
        expect(even.cells.at(-1).t).toBe(VALID - 1.5 * HOUR);
        // The pointer steps through every time a hex is centred on: every 45 minutes.
        expect(view.slots).toHaveLength(93);
        expect(view.slots[1] - view.slots[0]).toBe(0.75 * HOUR);
    });

    it('keeps "no data" apart from "not here": null is never zero', () => {
        const cells = view.rows.flatMap((row) => row.cells);
        const none = cells.filter((cell) => cell.p === null).length;
        const zero = cells.filter((cell) => cell.p === 0).length;
        expect(none).toBeGreaterThan(0);
        expect(zero).toBeGreaterThan(0);
        expect(cells.every((cell) => cell.p === null || (cell.p >= 0 && cell.p <= 1))).toBe(true);
        // A break is outlined on a hex that has data, and this file has one, near 12.5 km.
        const breaks = view.rows.flatMap((row) => row.cells.filter((cell) => cell.isBreak).map(() => row.heightM));
        expect(breaks).toEqual([12500]);
    });

    it('reads the model\'s lines and the ingredients of each analysis', () => {
        expect(view.gfs.points).toHaveLength(13);
        expect(view.gfs.points[0].t).toBe(VALID - 72 * HOUR);
        expect(view.gfs.points.at(-1)).toEqual({ t: VALID, thermalM: 10628, pv2M: 10733 });
        expect(view.order).toEqual(['jet', 'shear', 'tropopause', 'height_falls', 'turbulence', 'stable_layers']);
        expect(view.analyses).toHaveLength(13);
        expect(view.analyses.at(-1)).toEqual({ t: VALID, clear: [false, true, false, false, false, true], on: 2, unknown: 0 });
        // "Not measurable" is its own answer: it is neither present nor absent.
        const sixtyBefore = view.analyses.find((analysis) => analysis.t === VALID - 60 * HOUR);
        expect([sixtyBefore.on, sixtyBefore.unknown]).toEqual([3, 1]);
        expect(view.lit).toEqual([]);
        expect(view.newest).toEqual({ aircraft: 511, poolHours: 3, medianM: 10500, loM: 10000, hiM: 10750 });
    });

    it('lights only the hexes the producer names: the page holds no threshold', () => {
        const lit = tropopauseView({ ...fixture, lit: { offset_h: -1.5, heights_m: [8000, 9000, 10000] } });
        expect(lit.lit).toEqual([8000, 9000, 10000].map((heightM) => ({ t: VALID - 1.5 * HOUR, heightM })));
        // Six ingredients present and no `lit` in the file: still nothing lit.
        const all = structuredClone(fixture);
        all.ingredients.analyses.at(-1).clear = [true, true, true, true, true, true];
        expect(tropopauseView(all).lit).toEqual([]);
        const source = fs.readFileSync(path.join(repoRoot, 'public/js/tropopause.js'), 'utf8');
        expect(source).not.toMatch(/on\s*>=?\s*[2-6]\b/);
    });

    it('draws without the model or the ingredients when the file has neither', () => {
        const bare = tropopauseView({ ...fixture, gfs: null, ingredients: undefined, newest: undefined });
        expect(bare.gfs).toBeNull();
        expect(bare.analyses).toEqual([]);
        expect(bare.newest).toEqual({ aircraft: null, poolHours: null, medianM: null, loM: null, hiM: null });
        expect(bare.rows).toHaveLength(16);
    });

    it('refuses a file it cannot read, and a value that is not a probability', () => {
        expect(tropopauseView(null)).toBeNull();
        expect(tropopauseView({ ...fixture, product: 'aircraft_profile' })).toBeNull();
        expect(tropopauseView({ ...fixture, valid_time: 'yesterday' })).toBeNull();
        expect(tropopauseView({ ...fixture, hexes: { ...fixture.hexes, rows: [] } })).toBeNull();
        expect(tropopauseView({ ...fixture, hexes: { ...fixture.hexes, column_h: 0 } })).toBeNull();
        const odd = structuredClone(fixture);
        odd.hexes.rows[5].p[3] = 1.7;
        odd.hexes.rows[5].p[4] = '0.4';
        const cells = tropopauseView(odd).rows.find((row) => row.heightM === odd.hexes.rows[5].height_m).cells;
        expect([cells[3].p, cells[4].p]).toEqual([null, null]);
        // An analysis whose list does not match the ingredients' order is left out, not guessed at.
        const short = structuredClone(fixture);
        short.ingredients.analyses[0].clear = [true];
        expect(tropopauseView(short).analyses).toHaveLength(12);
    });
});

describe('what is drawn and said', () => {
    it('shades a probability in five steps and leaves the faintest unshaded', () => {
        expect(SHADES).toBe(5);
        expect([0, 0.019, 0.02, 0.19, 0.2, 0.5, 0.79, 0.8, 1].map(shadeOf)).toEqual([0, 0, 1, 1, 2, 3, 4, 5, 5]);
        expect([null, undefined, NaN].map(shadeOf)).toEqual([0, 0, 0]);
    });

    it('draws a hex as six corners round its centre', () => {
        expect(hexPath(100, 50, 10, 12)).toBe('M100.0,38.0L110.0,44.0L110.0,56.0L100.0,62.0L90.0,56.0L90.0,44.0Z');
    });

    it('names a height in kilometres and as the flight level a pilot would call it', () => {
        expect(kmLabel(10500)).toBe('10.5 km');
        expect(flightLevel(10500)).toBe('FL340');
        expect(flightLevel(8000)).toBe('FL260');
        expect(flightLevel(2500)).toBe('FL080');
    });

    it('finds the likeliest hex at a time, on it or on its edge', () => {
        // Sat 8 PM MST: a dark hex at 8.5 km in the real file.
        const best = likeliestAt(view, VALID - 39 * HOUR);
        expect(best.heightM).toBe(8500);
        expect(best.p).toBeGreaterThan(0.5);
        // The floor and ceiling rows are not heights and are never named as one.
        const edgesOnly = { ...view, rows: view.rows.filter((row) => row.edge) };
        expect(likeliestAt(edgesOnly, VALID - 39 * HOUR)).toBeNull();
    });

    it('takes the nearest analysis or model time only when it is near', () => {
        const list = [{ t: 0 }, { t: 6 * HOUR }];
        expect(nearestWithin(list, 2 * HOUR, 3 * HOUR)).toBe(list[0]);
        expect(nearestWithin(list, 4 * HOUR, 3 * HOUR)).toBe(list[1]);
        expect(nearestWithin(list, 10 * HOUR, 3 * HOUR)).toBeNull();
        expect(nearestWithin([], 0, HOUR)).toBeNull();
    });

    it('reads one time in words: a height, the model, and a count of ingredients', () => {
        const index = view.slots.indexOf(VALID - 39 * HOUR);
        const sentence = slotSentence(view, index);
        expect(sentence).toMatch(/^Sat 8 PM \(03Z\): tropopause most likely near 8\.5 km \(FL280\), \d+% in that hex; GFS 8\.0 km; fold ingredients 2 of 6\.$/);
        // The hexes' times are 45 minutes apart: one off the hour says so in both clocks.
        expect(slotLabel(VALID - 39 * HOUR)).toBe('Sat 8 PM (03Z)');
        expect(slotLabel(VALID - 1.5 * HOUR)).toBe('Mon 9:30 AM (1630Z)');
        expect(slotSentence(view, view.slots.length - 1)).toMatch(/^Mon 9:30 AM \(1630Z\): /);
        expect(countLabel({ on: 3, unknown: 1 }, 6)).toBe('3 of 6 (1 not measured)');
        expect(countLabel({ on: 0, unknown: 0 }, 6)).toBe('0 of 6');
        // A count, never a grade or a chance of a fold, whatever the slot.
        for (let i = 0; i < view.slots.length; i += 1) {
            expect(slotSentence(view, i)).not.toMatch(/potential|likelihood|chance|risk|low|moderate|high\b|fold (is|was) (likely|possible)/i);
        }
        const empty = { ...view, rows: view.rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell, p: null })) })) };
        expect(slotSentence(empty, index)).toContain('too few aircraft to say');
        const faint = { ...view, rows: view.rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell, p: cell.p === null ? null : 0.05 })) })) };
        expect(slotSentence(faint, index)).toContain('no height stands out');
    });

    // On a phone the hexes are not drawn (John, 7 Dec 2026): the meters are the chart, and the
    // pointer names what each one counts.
    it('reads one analysis in words on a phone: the count, and which ingredients it counts', () => {
        // A phone's chart is about 340 px wide and a tablet's over 500: only the phone loses the hexes.
        expect(HEXES_FROM_PX).toBe(480);
        const last = view.analyses.length - 1;
        expect(analysisSentence(view, last)).toBe(
            'Mon 11 AM (18Z): 2 of 6 fold ingredients present: wind changing with height through the jet; stable layers in climbs and descents.');
        const sixtyBefore = view.analyses.findIndex((analysis) => analysis.t === VALID - 60 * HOUR);
        expect(analysisSentence(view, sixtyBefore)).toBe(
            'Fri 11 PM (06Z): 3 of 6 (1 not measured) fold ingredients present: strong jet at 250 hPa; '
            + 'wind changing with height through the jet; tropopause low, falling or broken.');
        expect(analysisSentence(view, 0)).toBe('Fri 11 AM (18Z): 0 of 6 fold ingredients present.');
        for (let i = 0; i <= last; i += 1) {
            expect(analysisSentence(view, i)).not.toMatch(/potential|likelihood|chance|risk|moderate|fold (is|was) (likely|possible)/i);
        }
    });

    it('labels the axis at 00Z and 12Z, or at midnights alone on a phone', () => {
        const wide = synopticTicks(view.startMs, view.validMs, 900);
        expect(wide.map((tick) => tick.text)).toEqual(['Sat 00Z', '12Z', 'Sun 00Z', '12Z', 'Mon 00Z', '12Z']);
        expect(synopticTicks(view.startMs, view.validMs, 300).map((tick) => tick.text)).toEqual(['Sat 00Z', 'Sun 00Z', 'Mon 00Z']);
        expect(wide.every((tick) => tick.t > view.startMs && tick.t < view.validMs && tick.anchor === 'middle')).toBe(true);
    });

    it('says which analysis it is, how old, and from how many aircraft', () => {
        expect(tropopauseStamp(view, VALID + 2 * HOUR)).toBe(
            'Analysis for Mon 11 AM (18Z), 2 hours ago. Its newest 3 hours hold 511 aircraft. '
            + 'Tropopause then: 10.5 km (10.0 to 10.8), FL340.');
        expect(tropopauseStamp(view, VALID + 0.4 * HOUR)).toContain('under an hour ago');
        const noHeight = { ...view, newest: { ...view.newest, medianM: null } };
        expect(tropopauseStamp(noHeight, VALID + HOUR)).toBe('Analysis for Mon 11 AM (18Z), 1 hour ago. Its newest 3 hours hold 511 aircraft.');
    });
});

describe('when nothing is drawn', () => {
    it('draws an analysis up to two missed cycles old, and says so past that', () => {
        expect(STALE_AFTER_HOURS).toBe(13);
        expect(tropopauseNotice(view, VALID + 0.5 * HOUR)).toBeNull();
        expect(tropopauseNotice(view, VALID + 13 * HOUR)).toBeNull();
        expect(tropopauseNotice(view, VALID + 13.1 * HOUR)).toBe(
            'The newest upper-air analysis is for Mon 11 AM (18Z), 13 hours ago. '
            + 'One is made every six hours, so this one is out of date and is not drawn.');
        expect(tropopauseNotice(null, VALID)).toBe('The newest upper-air analysis could not be read, so nothing is drawn.');
    });
});
