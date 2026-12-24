// The three views of /forecast_weather: Public, Industry, Forecasters. The Clyfar page
// (/forecast_air_quality) adds a research comparison on the dev host only.
//
// One page, read by three kinds of reader. Each section says which views it belongs to
// (`data-views="industry forecasters"`), and this module shows the sections of the view chosen
// and hides the rest. A section in two views is one element, not two copies.
//
// The choice lives in the address (`?view=industry`), so a link opens the view it was copied
// from, and a bare link always opens on Public. Nothing is remembered on the device.
//
// The functions above the "drawing" line are pure and tested.

/** basinwx.dev: the one host that shows research work (the comparison, Ffion's outlook link). */
export const onDevHost = (host) => ['www.basinwx.dev', 'basinwx.dev'].includes(host);
export const hasExperiment = (host, path) => onDevHost(host)
    && /^\/forecast_air_quality\/?$/.test(path);
const pilot = typeof location !== 'undefined' && hasExperiment(location.hostname, location.pathname);
export const VIEWS = Object.freeze(['public', 'industry', 'forecasters', ...(pilot ? ['experimental'] : [])]);
export const DEFAULT_VIEW = 'public';
export const VIEW_LABELS = Object.freeze({ public: 'Public', industry: 'Industry', forecasters: 'Forecasters' });
// The tier of LLM text each view reads (llmForecast.js names the tiers).
export const VIEW_TIER = Object.freeze({ public: 'public', industry: 'industry', forecasters: 'expert' });

/**
 * The view an address asks for. A wall screen (`?kiosk=1`) with no view named gets Industry,
 * where the map is: on Public the map is not on the page, so it would never play.
 */
export function viewFromSearch(search) {
    const params = new URLSearchParams(search);
    const asked = params.get('view');
    if (VIEWS.includes(asked)) return asked;
    return params.get('kiosk') === '1' ? 'industry' : DEFAULT_VIEW;
}

/**
 * The address's query with a view or a place changed, every other parameter kept. The default
 * view is left out, so the plain address stays plain; a place is left out when it is null.
 */
export function searchWith(search, { view, place } = {}) {
    const params = new URLSearchParams(search);
    if (view !== undefined) {
        // A wall screen's own default is Industry, so there "public" has to be said.
        const implied = params.get('kiosk') === '1' ? 'industry' : DEFAULT_VIEW;
        if (view === implied || !VIEWS.includes(view)) params.delete('view');
        else params.set('view', view);
    }
    if (place !== undefined) {
        if (place === null || place === '') params.delete('place');
        else params.set('place', place);
    }
    const text = params.toString();
    return text ? `?${text}` : '';
}

/** True when a section whose `data-views` is `views` belongs to `view`. */
export function sectionVisible(views, view) {
    return String(views ?? '').split(/\s+/).includes(view);
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

let current = DEFAULT_VIEW;

/** The view on show. */
export const currentView = () => current;

function replaceSearch(search) {
    if (typeof history === 'undefined' || typeof location === 'undefined') return;
    history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`);
}

/** Put the chosen place in the address (null takes it out). Used by townForecast.js. */
export function writePlace(place) {
    if (typeof location === 'undefined') return;
    replaceSearch(searchWith(location.search, { place }));
}

/** The place the address asks for, or null. */
export function placeFromAddress() {
    if (typeof location === 'undefined') return null;
    return new URLSearchParams(location.search).get('place');
}

function show(view, { focus = false, write = true } = {}) {
    current = view;
    const tabs = [...document.querySelectorAll('#weather-view-tabs [data-view]')];
    for (const tab of tabs) {
        const on = tab.dataset.view === view;
        tab.classList.toggle('active', on);
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        if (on && focus) tab.focus();
    }
    const panel = document.getElementById('weather-view-panel');
    if (panel) {
        panel.dataset.view = view;
        panel.setAttribute('aria-labelledby', `weather-view-${view}`);
    }
    for (const section of document.querySelectorAll('[data-views]')) {
        section.hidden = !sectionVisible(section.dataset.views, view);
    }
    // The LLM text follows the view: llmText.js redraws when this attribute changes.
    for (const block of document.querySelectorAll('[data-llm-follows-view]')) {
        if (view !== 'experimental') block.dataset.llmTier = VIEW_TIER[view];
    }
    if (write) replaceSearch(searchWith(location.search, { view }));
    document.dispatchEvent(new CustomEvent('weatherview', { detail: { view } }));
}

if (typeof document !== 'undefined' && document.getElementById('weather-view-tabs')) {
    if (pilot) {
        const last = document.getElementById('weather-view-forecasters');
        const tab = last.cloneNode(false);
        tab.id = 'weather-view-experimental';
        tab.dataset.view = 'experimental';
        tab.textContent = 'Experimental';
        last.after(tab);
    }
    const tabs = [...document.querySelectorAll('#weather-view-tabs [data-view]')];
    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => show(tab.dataset.view));
        tab.addEventListener('keydown', (event) => {
            const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
            if (step) {
                event.preventDefault();
                show(tabs[(index + step + tabs.length) % tabs.length].dataset.view, { focus: true });
            } else if (event.key === 'Home' || event.key === 'End') {
                event.preventDefault();
                show(tabs[event.key === 'Home' ? 0 : tabs.length - 1].dataset.view, { focus: true });
            }
        });
    });
    // The address is left as it came: only a choice made on the page rewrites it.
    show(viewFromSearch(location.search), { write: false });
}
