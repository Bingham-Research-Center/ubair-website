import { DEFAULT_PLACE, DISPLAY_NAMES, ROUTE_US40, STRIP_ROWS, displayName, onHighway, placeSlug, resolvePlace, routeOf } from '../weatherPlaces.js';

// What the weather page calls the forecast points, and which of them the picker offers.

describe('displayName', () => {
    test('the point at Jensen is called Jensen, not after its weather station', () => {
        expect(displayName({ id: 'split_mountain', name: 'Split Mountain' })).toBe('Jensen');
        expect(DISPLAY_NAMES).toEqual({ split_mountain: 'Jensen' });
    });

    test('every other point keeps the name the file gives it', () => {
        expect(displayName({ id: 'vernal', name: 'Vernal' })).toBe('Vernal');
        expect(displayName({ id: 'altamont', name: 'Altamont' })).toBe('Altamont');
        expect(displayName({ id: 'toString', name: 'Odd' })).toBe('Odd');
        expect(displayName(undefined)).toBe('');
    });
});

describe('routeOf', () => {
    test('the route the file states', () => {
        expect(routeOf({ id: 'vernal', route: 'us40' })).toBe('us40');
        expect(routeOf({ id: 'altamont', route: 'off_highway' })).toBe('off_highway');
    });

    test('a point that states none is on US-40, as every run before the field was', () => {
        expect(ROUTE_US40).toBe('us40');
        for (const station of [{ id: 'vernal' }, { id: 'vernal', route: '' }, { id: 'vernal', route: null }, { id: 'vernal', route: 7 }, undefined]) {
            expect(routeOf(station)).toBe('us40');
        }
    });

    test('only "us40" is on the line; any other value is off it, known or not', () => {
        expect(onHighway({ id: 'vernal' })).toBe(true);
        expect(onHighway({ id: 'vernal', route: 'us40' })).toBe(true);
        expect(onHighway({ id: 'altamont', route: 'off_highway' })).toBe(false);
        expect(onHighway({ id: 'manila', route: 'us191' })).toBe(false);
        expect(onHighway({ id: 'vernal', route: 'US40' })).toBe(false);
    });
});

describe('the picker', () => {
    test('offers nine places along US-40, west to east, and opens on Vernal', () => {
        const [row] = STRIP_ROWS;
        expect(STRIP_ROWS).toHaveLength(1);
        // Ten ids for nine places: Jensen may arrive under its old id or a new one.
        expect(row.ids).toEqual(['daniels_summit', 'fruitland', 'duchesne', 'myton', 'roosevelt', 'fort_duchesne', 'vernal',
            'split_mountain', 'jensen', 'dinosaur']);
        expect(row.ids).toContain(DEFAULT_PLACE);
        for (const left of ['strawberry', 'starvation', 'little_red_fox', 'east_lapoint', 'asphalt_ridge']) {
            expect(row.ids).not.toContain(left);
        }
    });
});

describe('resolvePlace', () => {
    const ids = ['daniels_summit', 'vernal', 'split_mountain', 'dinosaur'];

    test('an id the run has', () => {
        expect(resolvePlace('vernal', ids)).toBe('vernal');
        expect(resolvePlace('Vernal', ids)).toBe('vernal');
    });

    test('Jensen by either id, whichever the run uses', () => {
        expect(resolvePlace('jensen', ids)).toBe('split_mountain');
        expect(resolvePlace('split_mountain', ids)).toBe('split_mountain');
        expect(resolvePlace('split_mountain', ['vernal', 'jensen'])).toBe('jensen');
    });

    test('null for a place the run does not have, or no place at all', () => {
        expect(resolvePlace('altamont', ids)).toBeNull();
        expect(resolvePlace('', ids)).toBeNull();
        expect(resolvePlace(null, ids)).toBeNull();
        expect(resolvePlace('constructor', ids)).toBeNull();
    });

    test('the address says jensen', () => {
        expect(placeSlug('split_mountain')).toBe('jensen');
        expect(placeSlug('roosevelt')).toBe('roosevelt');
        expect(resolvePlace(placeSlug('split_mountain'), ids)).toBe('split_mountain');
    });
});
