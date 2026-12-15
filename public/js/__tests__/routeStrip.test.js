import fs from 'fs';
import { profilePoints } from '../basinProfile.js';
import { MIN_DOT_GAP, offHighwayPlaces, placeLabel, stepPlace, stripLayout, stripPlaces } from '../routeStrip.js';
import { STRIP_ROWS } from '../weatherPlaces.js';

// The place picker: nine of the run's points as dots along US-40, and a button for each town
// the run marks as off the highway.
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

// The four towns the producer is to add (CHPC, 5 Dec 2026): last in the file, marked with
// `route`, with the place's own height and no station.
const OFF_HIGHWAY = [
    ['altamont', 'Altamont', 40.3594, -110.28627, 1946], ['neola', 'Neola', 40.43329, -110.02988, 1836],
    ['tabiona', 'Tabiona', 40.35444, -110.71008, 1989], ['bonanza', 'Bonanza', 40.017, -109.179, 1596],
].map(([id, name, lat, lon, elevation_m]) => ({ id, name, lat, lon, elevation_m, reference_stid: null, route: 'off_highway' }));
const WITH_ROUTES = { stations: [...STATIONS.map((station) => ({ ...station, route: 'us40' })), ...OFF_HIGHWAY] };

describe('towns off the highway', () => {
    test('a run that marks no route has none: every run before the field was the highway', () => {
        expect(offHighwayPlaces({ stations: STATIONS })).toEqual([]);
        expect(offHighwayPlaces(null)).toEqual([]);
    });

    test('they are offered in the order the file lists them, each with its height', () => {
        expect(offHighwayPlaces(WITH_ROUTES)).toEqual([
            { id: 'altamont', name: 'Altamont', elevationFt: 6380 }, { id: 'neola', name: 'Neola', elevationFt: 6020 },
            { id: 'tabiona', name: 'Tabiona', elevationFt: 6530 }, { id: 'bonanza', name: 'Bonanza', elevationFt: 5240 },
        ]);
    });

    test('the dots along the road are the same with them in the file as without', () => {
        expect(stripPlaces(profilePoints(WITH_ROUTES), STRIP_ROWS[0])).toEqual(PLACES);
    });

    test('a route the site does not know is off the highway too, never a dot on the road', () => {
        const odd = { stations: [...STATIONS, { ...OFF_HIGHWAY[0], route: 'us191' }] };
        expect(offHighwayPlaces(odd).map((place) => place.id)).toEqual(['altamont']);
        expect(profilePoints(odd)).toHaveLength(STATIONS.length);
    });

    test('a town with no height in the file is named without one', () => {
        const [town] = offHighwayPlaces({ stations: [{ id: 'neola', name: 'Neola', route: 'off_highway' }] });
        expect(town).toEqual({ id: 'neola', name: 'Neola', elevationFt: null });
        expect(placeLabel(town)).toBe('Neola');
    });
});

describe('a run without Little Red Fox', () => {
    // The producer drops it from the file (John, 5 Dec 2026): thirteen points, Duchesne then Myton.
    const thirteen = { stations: STATIONS.filter((station) => station.id !== 'little_red_fox') };

    test('the picker offers the same nine places', () => {
        expect(stripPlaces(profilePoints(thirteen), STRIP_ROWS[0]).map((place) => place.id)).toEqual(PLACES.map((place) => place.id));
    });

    test('the line along the road runs straight from Duchesne to Myton', () => {
        const ids = profilePoints(thirteen).map((point) => point.id);
        expect(ids).toHaveLength(13);
        expect(ids[ids.indexOf('duchesne') + 1]).toBe('myton');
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

describe('in metric units (issue 552)', () => {
    test('a place\'s height in metres, to the ten', () => {
        expect(placeLabel({ name: 'Vernal', elevationFt: 5320 }, 'metric')).toBe('Vernal, 1,620 m');
        expect(placeLabel({ name: 'Vernal', elevationFt: 5320 })).toBe('Vernal, 5,320 ft');
        expect(placeLabel({ name: 'Altamont', elevationFt: null }, 'metric')).toBe('Altamont');
    });
});
