// The units /forecast_weather draws in (issue 552, part 2).
//
// The reader's choice is the site's one stored choice (units.js), so Metric picked on the
// roads page or the homepage map is Metric here too, and the other way round. The switch sits
// beside the view tabs on Public and Industry. The Forecasters view stays in U.S. units and has
// no switch (John, 7 and 8 Dec 2026): `unitsForView` says which units a view draws in.
//
// Every drawing on the page reads `pageUnits()` when it draws, and asks `onUnitsChange` to be
// called when the answer changes: the reader flips the switch, changes view between Industry
// and Forecasters, or makes a choice on another tab.
//
// `unitsForView` is pure and tested; the rest touches the page.

import { storeUnits, storedUnits, watchUnits } from './units.js';
import { currentView } from './weatherViews.js';

/** 'us' or 'metric': what `view` draws in when the reader has chosen `chosen`. */
export function unitsForView(view, chosen) {
    if (view === 'forecasters') return 'us';
    return chosen === 'metric' ? 'metric' : 'us';
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

let chosen = storedUnits();
let drawn = null;
const listeners = [];

/** The units the page draws in now. */
export const pageUnits = () => unitsForView(currentView(), chosen);

/** Call `redraw(units)` whenever the page's units change. */
export function onUnitsChange(redraw) {
    listeners.push(redraw);
}

function drawSwitch() {
    const box = document.getElementById('weather-units');
    const toggle = document.getElementById('weather-units-toggle');
    if (box) box.hidden = currentView() === 'forecasters';
    if (toggle) toggle.setAttribute('aria-checked', String(chosen === 'metric'));
}

function changed() {
    drawSwitch();
    const units = pageUnits();
    if (units === drawn) return;
    drawn = units;
    for (const redraw of listeners) redraw(units);
}

if (typeof document !== 'undefined' && document.getElementById('weather-units')) {
    drawn = pageUnits();
    drawSwitch();
    document.getElementById('weather-units-toggle')?.addEventListener('click', () => {
        chosen = chosen === 'metric' ? 'us' : 'metric';
        storeUnits(chosen);
        changed();
    });
    // weatherViews.js has switched the sections by the time it says the view changed.
    document.addEventListener('weatherview', changed);
    watchUnits((units) => {
        chosen = units;
        changed();
    });
}
