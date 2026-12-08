// What the reader has chosen on the aviation page: the airport, the units, and whether the
// runway diagrams are detailed. Every part of the page reads it here and redraws on the
// `aviationchange` event.
//
// The airport and "detailed" live in the address, like the view (`?airport=K74V&detail=1`), so
// a link opens what it was copied from and a bare link is Vernal, plain. The units are the
// site's one stored choice (units.js), shared with every other switch on the site.

import { airportById, airportFromSearch, searchWithAirport } from './airports.js';
import { storedUnits, storeUnits, watchUnits } from './units.js';

let state = null;

const hasDocument = typeof document !== 'undefined' && typeof location !== 'undefined';

/** `{ airport, units, detailed }` */
export function aviationState() {
    if (!state) {
        const search = hasDocument ? location.search : '';
        state = {
            airport: airportFromSearch(search),
            units: storedUnits(),
            detailed: new URLSearchParams(search).get('detail') === '1',
        };
    }
    return state;
}

function emit() {
    if (hasDocument) document.dispatchEvent(new CustomEvent('aviationchange', { detail: { ...aviationState() } }));
}

function rewrite(search) {
    if (!hasDocument) return;
    history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`);
}

export function setAirport(id) {
    const airport = airportById(id);
    if (!airport || airport.id === aviationState().airport.id) return;
    state.airport = airport;
    if (hasDocument) rewrite(searchWithAirport(location.search, airport.id));
    emit();
}

export function setUnits(units) {
    storeUnits(units);
    aviationState().units = units === 'metric' ? 'metric' : 'us';
    emit();
}

export function setDetailed(on) {
    aviationState().detailed = Boolean(on);
    if (hasDocument) {
        const params = new URLSearchParams(location.search);
        if (on) params.set('detail', '1');
        else params.delete('detail');
        const text = params.toString();
        rewrite(text ? `?${text}` : '');
    }
    emit();
}

// Another tab, or the back button, may change the units behind the page.
watchUnits((units) => {
    aviationState().units = units;
    emit();
});
