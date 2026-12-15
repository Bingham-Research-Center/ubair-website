// The places the weather page names, and what it calls them.
//
// The town forecast file lists points along US-40, some named after the weather station beside
// them rather than the town a reader knows, and (once the producer sends them) towns off the
// highway. This module holds the page's own answers: what a point is called here, which route
// it is on, and which points the place picker offers. The side view draws every point on the
// highway and no other.
//
// Pure: nothing here touches the page.

/** A point's name on this site, where it differs from the name in the file. */
export const DISPLAY_NAMES = Object.freeze({
    // The point is at Jensen (40.38, -109.357); the file names it after its station, SPMU1.
    split_mountain: 'Jensen',
});

export function displayName(station) {
    const own = Object.hasOwn(DISPLAY_NAMES, station?.id) ? DISPLAY_NAMES[station.id] : null;
    return own ?? String(station?.name ?? '');
}

/** The value of a station's `route` for a point on the line the side view draws. */
export const ROUTE_US40 = 'us40';

/**
 * The route a point is on, as the file states it in `route`. A point that states none is on
 * US-40: every run made before the field existed was the highway and nothing else.
 */
export function routeOf(station) {
    return typeof station?.route === 'string' && station.route !== '' ? station.route : ROUTE_US40;
}

/** Whether a point belongs on the line along US-40. Any other route, known or not, does not. */
export const onHighway = (station) => routeOf(station) === ROUTE_US40;

/**
 * The rows of the place picker's strip. One: the places along US-40, by the ids the file
 * uses. A row lists every id a place may arrive under, so a rename at the producer
 * (split_mountain to jensen) needs no change here. Towns off the highway are not listed
 * here: the picker offers every one the file marks with another route (routeStrip.js).
 */
export const STRIP_ROWS = Object.freeze([
    Object.freeze({
        key: 'us40',
        label: 'Along US-40, west to east',
        ids: Object.freeze(['daniels_summit', 'fruitland', 'duchesne', 'myton', 'roosevelt', 'fort_duchesne', 'vernal',
            'split_mountain', 'jensen', 'dinosaur']),
    }),
]);

export const DEFAULT_PLACE = 'vernal';

// Two ids for one place: the address may carry either.
const ALIASES = Object.freeze({ jensen: 'split_mountain', split_mountain: 'jensen' });

/** The id in `ids` that `slug` names, by either of a place's ids, or null. */
export function resolvePlace(slug, ids) {
    if (typeof slug !== 'string' || slug === '') return null;
    const wanted = slug.toLowerCase();
    if (ids.includes(wanted)) return wanted;
    const other = Object.hasOwn(ALIASES, wanted) ? ALIASES[wanted] : null;
    return other && ids.includes(other) ? other : null;
}

/** What the address says for a place: the name a reader knows, where the id is a station's. */
export function placeSlug(id) {
    return id === 'split_mountain' ? 'jensen' : id;
}
