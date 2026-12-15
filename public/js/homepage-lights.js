// Homepage status lights: Weather now, the forecast tile ("Tonight"), Ozone, Roads now, and
// Precip next 6 h.
//
// This file only draws. The server decides every colour and every word
// (server/statusLights.js) and sends them from /api/status-lights; nothing here has a
// threshold in it. Three rules for the drawing:
//
//  - Grey means "not known". A tile is grey until its data arrives, and goes back to grey if a
//    refresh fails. It never keeps showing a colour it can no longer vouch for.
//  - Quiet means "checked, nothing found" on a tile that watches for something uncommon (an
//    alert, a strong forecast, an ozone risk). It is drawn without a colour, so green is left
//    to Roads now. Which tile is quiet and which green is the server's call, like the rest.
//  - The words carry the meaning and the colour repeats it, so each line starts with a word a
//    screen reader says aloud ("Warning", "Caution", "Clear", "No data").
//  - Text from the server goes in as text, never as HTML.
//
// The only icons are the precipitation types, which are data: a snowflake, a rain cloud, or
// both for a mix. The four lights are a colour block and words.
//
// The Weather and Roads lights also say where (`areas`). This file does not draw them: it
// hands each answer on to whoever asked (onStatusLights), and the map below does.

const REFRESH_MS = 5 * 60 * 1000;

export const LEVELS = ['red', 'amber', 'green', 'quiet', 'grey'];
export const LEVEL_WORDS = { red: 'Warning', amber: 'Caution', green: 'Clear', quiet: 'Quiet', grey: 'No data' };

export const PRECIP_WORDS = { snow: 'Snow', rain: 'Rain', mix: 'Mix', dry: 'Dry' };
// Font Awesome names. homepage.test.js allows exactly these on the homepage.
export const PRECIP_ICONS = { snow: ['fa-snowflake'], rain: ['fa-cloud-rain'], mix: ['fa-cloud-rain', 'fa-snowflake'], dry: [] };

const UNAVAILABLE = 'The status could not be loaded just now.';

/** What one light tile shows. Anything unexpected from the server draws as grey. */
export function lightView(light) {
    const level = LEVELS.includes(light?.level) ? light.level : 'grey';
    const line = typeof light?.line === 'string' && light.line.trim() ? light.line : 'Status unavailable';
    const detail = typeof light?.detail === 'string' ? light.detail : '';
    return { level, word: LEVEL_WORDS[level], line, detail };
}

/** The rows of the precipitation tile, top band first; empty when there is no forecast. */
export function precipRows(precip) {
    if (precip?.status !== 'ok' || !Array.isArray(precip.bands)) return [];
    return precip.bands.map((band) => {
        const known = Object.hasOwn(PRECIP_WORDS, band?.type);
        const words = known ? PRECIP_WORDS[band.type] : 'No forecast';
        return {
            label: String(band?.label ?? ''),
            range: String(band?.range ?? ''),
            words: known && band.extent ? `${words} ${band.extent}` : words,
            icons: known ? PRECIP_ICONS[band.type] : [],
            detail: String(band?.detail ?? ''),
        };
    });
}

function setWhy(tile, text) {
    const why = tile.querySelector('.status-light-why');
    if (!why) return;
    why.hidden = !text;
    const paragraph = why.querySelector('p');
    if (paragraph) paragraph.textContent = text;
}

/**
 * The forecast tile is named for the part of the day it covers ("Tonight", "Tomorrow morning").
 * The server works the name out from the clock; until it answers, the tile keeps the plain
 * name the page was sent with.
 */
export function tileLabel(light, fallback) {
    return typeof light?.label === 'string' && light.label.trim() ? light.label.trim() : fallback;
}

function drawLight(tile, light) {
    const view = lightView(light);
    tile.dataset.level = view.level;
    const label = tile.querySelector('.status-light-label[data-default-label]');
    if (label) label.textContent = tileLabel(light, label.dataset.defaultLabel);
    const text = tile.querySelector('.status-light-text');
    if (text) {
        const word = document.createElement('span');
        word.className = 'visually-hidden';
        word.textContent = `${view.word}: `;
        text.replaceChildren(word, view.line);
    }
    setWhy(tile, view.detail);
}

function drawPrecip(tile, precip) {
    const bands = tile.querySelector('.precip-bands');
    if (!bands) return;
    const rows = precipRows(precip);
    if (rows.length === 0) {
        const text = document.createElement('span');
        text.className = 'status-light-text';
        text.textContent = 'Forecast unavailable';
        bands.replaceChildren(text);
        setWhy(tile, typeof precip?.detail === 'string' ? precip.detail : UNAVAILABLE);
        return;
    }
    bands.replaceChildren(...rows.flatMap((row) => {
        const label = document.createElement('span');
        label.className = 'precip-band-label';
        label.textContent = row.label;
        label.title = row.range;
        const value = document.createElement('span');
        value.className = 'precip-band-value';
        for (const icon of row.icons) {
            const glyph = document.createElement('i');
            glyph.className = `fas ${icon}`;
            glyph.setAttribute('aria-hidden', 'true');
            value.append(glyph);
        }
        value.append(row.words);
        return [label, value];
    }));
    const lines = rows.map((row) => `${row.label} (${row.range}): ${row.detail}`);
    setWhy(tile, [precip.detail, ...lines].filter(Boolean).join(' '));
}

function draw(body) {
    const lights = Object.fromEntries((body?.lights || []).map((light) => [light?.key, light]));
    for (const key of ['weather', 'ahead', 'ozone', 'roads']) {
        const tile = document.getElementById(`light-${key}`);
        if (tile) drawLight(tile, lights[key] ?? { level: 'grey', line: 'Status unavailable', detail: UNAVAILABLE });
    }
    const precipTile = document.getElementById('light-precip');
    if (precipTile) drawPrecip(precipTile, body?.precip ?? null);
}

// The newest answer, for the map: `undefined` until the first one arrives, then the body, or
// null when a refresh failed (the map then takes its hazard shapes down, as the tiles go grey).
let latest;
const listeners = new Set();

/** Call `listener(body)` with every answer from now on, and at once with the newest if any. */
export function onStatusLights(listener) {
    listeners.add(listener);
    if (latest !== undefined) listener(latest);
}

function announce(body) {
    latest = body;
    for (const listener of listeners) {
        try {
            listener(body);
        } catch (error) {
            console.error('homepage: a status-lights listener failed', error);
        }
    }
}

async function loadLights() {
    let body = null;
    try {
        const response = await fetch('/api/status-lights', { cache: 'no-store' });
        if (!response.ok) throw new Error(`status ${response.status}`);
        body = await response.json();
    } catch (error) {
        console.warn('homepage: status lights unavailable', error);
    }
    draw(body);
    announce(body);
}

if (typeof document !== 'undefined' && document.getElementById('status-lights')) {
    loadLights();
    setInterval(loadLights, REFRESH_MS);
}
