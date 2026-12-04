import fs from 'fs';
import { profilePoints } from '../basinProfile.js';
import { MIN_DOT_GAP, placeLabel, stepPlace, stripLayout, stripPlaces } from '../routeStrip.js';
import { STRIP_ROWS } from '../weatherPlaces.js';

// The place picker: nine of the run's fourteen points as dots along US-40.
// The stations are the real ones of the 19Z run of 4 Dec 2026 (id, name, lat, lon, metres).

const STATIONS = [
    ['daniels_summit', 'Daniels Summit', 40.29, -111.25, 2497], ['strawberry', 'Strawberry', 40.242, -111.177, 2328],
    ['fruitland', 'Fruitland', 40.207, -110.842, 2002], ['starvation', 'Starvation', 40.173, -110.493, 1757],
    ['duchesne', 'Duchesne', 40.163, -110.402, 1684], ['little_red_fox', 'Little Red Fox', 40.18, -110.305, 1645],
    ['myton', 'Myton', 40.193, -110.063, 1554], ['roosevelt', 'Roosevelt', 40.3, -109.989, 1580],
    ['fort_duchesne', 'Fort Duchesne', 40.285, -109.862, 1529], ['east_lapoint', 'East Lapoint', 40.42, -109.67, 1736],
    ['asphalt_ridge', 'Asphalt Ridge', 40.416, -109.582, 1741], ['vernal', 'Vernal', 40.455, -109.53, 1622],
    ['split_mountain', 'Split Mountain', 40.38, -109.357, 1475], ['dinosaur', 'Dinosaur', 40.244, -108.972, 1463],
].map(([id, name, lat, lon, elevation_m]) => ({ id, name, lat, lon, elevation_m }));
const POINTS = profilePoints({ stations: STATIONS });
const PLACES = stripPlaces(POINTS, STRIP_ROWS[0]);

describe('stripPlaces', () => {
    test('the nine places the picker names, west to east, under the names this site uses', () => {
        expect(PLACES.map((place) => place.name)).toEqual(['Daniels Summit', 'Fruitland', 'Duchesne', 'Myton', 'Roosevelt',
            'Fort Duchesne', 'Vernal', 'Jensen', 'Dinosaur']);
    });

    test('a place the run does not carry is simply not offered', () => {
        const without = stripPlaces(profilePoints({ stations: STATIONS.filter((station) => station.id !== 'myton') }), STRIP_ROWS[0]);
        expect(without).toHaveLength(8);
        expect(stripPlaces([], STRIP_ROWS[0])).toEqual([]);
    });

    test('says where a place is and how high', () => {
        expect(placeLabel(PLACES.find((place) => place.id === 'vernal'))).toBe('Vernal, 5,320 ft');
        expect(placeLabel(PLACES.find((place) => place.id === 'split_mountain'))).toBe('Jensen, 4,840 ft');
    });
});

describe('stripLayout', () => {
    const gaps = (layout) => PLACES.map((place) => layout.xs[place.id]).map((px, i, all) => (i === 0 ? Infinity : px - all[i - 1]));

    test('on a wide screen the dots sit at their distance along the road', () => {
        const layout = stripLayout(PLACES, 1000);
        expect(layout.even).toBe(false);
        expect(layout.xs.daniels_summit).toBe(20);
        expect(layout.xs.dinosaur).toBe(980);
        // Roosevelt is a few miles from Myton and a long way from Duchesne.
        expect(layout.xs.roosevelt - layout.xs.myton).toBeLessThan(layout.xs.myton - layout.xs.duchesne);
        expect(Math.min(...gaps(layout))).toBeGreaterThanOrEqual(MIN_DOT_GAP);
    });

    test('on a phone the dots are spaced evenly, so each can be tapped', () => {
        // At true distance Myton, Roosevelt and Fort Duchesne are under 20 px apart at this width.
        const layout = stripLayout(PLACES, 330);
        expect(layout.even).toBe(true);
        const steps = gaps(layout).slice(1);
        expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(0.001);
        expect(Math.min(...steps)).toBeGreaterThanOrEqual(MIN_DOT_GAP);
        expect(layout.xs.daniels_summit).toBe(20);
        expect(layout.xs.dinosaur).toBe(310);
    });

    test('keeps west to the left of east at every width', () => {
        for (const width of [280, 330, 390, 600, 800, 1400]) {
            expect(gaps(stripLayout(PLACES, width)).every((gap) => gap > 0)).toBe(true);
        }
    });

    test('one place sits in the middle; none is no layout', () => {
        expect(stripLayout([PLACES[0]], 300).xs.daniels_summit).toBe(150);
        expect(stripLayout([], 300)).toEqual({ xs: {}, even: false });
    });
});

describe('stepPlace', () => {
    const ids = PLACES.map((place) => place.id);

    test('one place west or east', () => {
        expect(stepPlace(ids, 'vernal', 1)).toBe('split_mountain');
        expect(stepPlace(ids, 'vernal', -1)).toBe('fort_duchesne');
    });

    test('nothing beyond either end: the row does not wrap', () => {
        expect(stepPlace(ids, 'daniels_summit', -1)).toBeNull();
        expect(stepPlace(ids, 'dinosaur', 1)).toBeNull();
    });

    test('from a place off the strip, east starts at the west end and west at the east end', () => {
        expect(stepPlace(ids, 'starvation', 1)).toBe('daniels_summit');
        expect(stepPlace(ids, 'starvation', -1)).toBe('dinosaur');
        expect(stepPlace([], 'vernal', 1)).toBeNull();
    });
});

describe('the module', () => {
    const source = fs.readFileSync(new URL('../routeStrip.js', import.meta.url), 'utf8');

    test('draws from the run it is handed: it fetches nothing and holds no colour', () => {
        expect(source).not.toMatch(/\bfetch\(/);
        expect(source).not.toMatch(/#[0-9a-fA-F]{6}\b|rgba?\(\s*\d|style=["'`]/);
    });

    test('is a set of choices a keyboard and a screen reader can use', () => {
        for (const piece of ["role: 'radiogroup'", "role: 'radio'", "'aria-checked'", 'ArrowRight', 'ArrowLeft']) {
            expect(source).toContain(piece);
        }
    });
});
