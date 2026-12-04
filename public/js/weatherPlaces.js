// The places the weather page names, and what it calls them.
//
// The town forecast file lists fourteen points along US-40, some named after the weather
// station beside them rather than the town a reader knows. This module holds the page's own
// answers: what a point is called here, and which points the place picker offers. The side
// view still draws every point in the file.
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

/**
 * The rows of the place picker. One today: the places along US-40, by the ids the file uses.
 * A row lists every id a place may arrive under, so a rename at the producer (split_mountain
 * to jensen) needs no change here. Towns off the highway would be a second row.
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
