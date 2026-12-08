// The one units choice for the site (issue 552): "U.S." or "Metric", U.S. until the reader
// chooses. It is kept in the browser's storage under the key the roads switch has always
// used (roads/UnitsSystem.js), so a choice made on one page is the choice on the next.
// Nothing goes in the address, and nothing is sent to the server.

export const UNITS_KEY = 'unitsSystem';
// What is kept. "imperial" is the roads switch's old word: kept, so a choice already stored
// still reads. No page prints it.
const KEPT = Object.freeze({ us: 'imperial', metric: 'metric' });

/** 'us' or 'metric'. A browser that blocks storage throws on any read: U.S. then, each visit. */
export function storedUnits() {
    try {
        return localStorage.getItem(UNITS_KEY) === KEPT.metric ? 'metric' : 'us';
    } catch {
        return 'us';
    }
}

/** Keep the choice. With storage blocked or full it lasts for the visit, on the page that set it. */
export function storeUnits(units) {
    try {
        localStorage.setItem(UNITS_KEY, units === 'metric' ? KEPT.metric : KEPT.us);
    } catch { /* the switch still works for this visit */ }
}

/**
 * Call `apply(units)` when the choice may have changed behind the page: another tab set it,
 * or the page was brought back by the back button as it was left.
 */
export function watchUnits(apply) {
    if (typeof window === 'undefined') return;
    window.addEventListener('storage', (event) => {
        if (event.key === UNITS_KEY || event.key === null) apply(storedUnits());
    });
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) apply(storedUnits());
    });
}
