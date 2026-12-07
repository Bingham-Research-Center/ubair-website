// Homepage temperature strip: the air temperature in each Basin town, in one line under the
// status lights, from the newest observation file CHPC uploaded.
//
// Until 7 Dec 2026 this was three tiles for Vernal airport alone, which told a reader in
// Roosevelt or Duchesne nothing about where they stood. Humidity and wind left the header with
// the tiles: each station's are in its popup on the map below, which also carries the numbers.
//
// The towns and their stations are HOME_TOWNS in config.js. Nothing here falls back to
// placeholder or simulated values: a town with no current reading is left out, and if the file
// cannot be read the strip says so.

import { getLatestFilename } from './api.js';
import { toFahrenheit } from './met.js';
import { HOME_TOWNS, STATIONS } from './config.js';
import { MAX_AGE_MINUTES } from './mapShared.js';

const TIME_ZONE = 'America/Denver';
const REFRESH_MS = 10 * 60 * 1000;
// The same rule as the map below: a reading older than this is not shown as current.
const MAX_AGE_MS = MAX_AGE_MINUTES.default * 60 * 1000;
// A clock a few minutes fast at the station is still "now"; a reading from tomorrow is not.
const MAX_AHEAD_MS = 10 * 60 * 1000;

/** One station's newest air temperature that can be shown: { tempF, time } or null. */
export function stationTemperature(rows, stid, nowMs) {
    let best = null;
    for (const row of rows || []) {
        if (row?.stid !== stid || row.variable !== 'air_temp') continue;
        const tempF = toFahrenheit(row.value, row.units);
        const at = Date.parse(row.date_time);
        if (tempF === null || !Number.isFinite(at)) continue;
        if (nowMs - at > MAX_AGE_MS || at - nowMs > MAX_AHEAD_MS) continue;
        if (!best || at > Date.parse(best.time)) best = { tempF, time: row.date_time };
    }
    return best;
}

/**
 * The strip's entries, in the order of `towns`: { town, stid, station, tempF, time }. A town
 * takes the first of its stations with a current reading; a town with none is left out.
 */
export function townTemperatures(rows, nowMs, towns = HOME_TOWNS) {
    const out = [];
    for (const town of towns) {
        for (const stid of town.stations) {
            const reading = stationTemperature(rows, stid, nowMs);
            if (!reading) continue;
            out.push({ town: town.name, stid, station: STATIONS[stid]?.name ?? stid, ...reading });
            break;
        }
    }
    return out;
}

export function temperatureLabel(tempF) {
    return Number.isFinite(tempF) ? `${Math.round(tempF)}°` : '--';
}

const localTime = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
});

// `time` is an ISO string or epoch milliseconds.
function clockParts(time) {
    const ms = typeof time === 'number' ? time : Date.parse(time);
    const p = Object.fromEntries(localTime.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return { clock: `${p.hour}:${p.minute} ${String(p.dayPeriod).toUpperCase()}`, zone: p.timeZoneName };
}

/** '12:55 PM MST' */
export function clockLabel(time) {
    const { clock, zone } = clockParts(time);
    return `${clock} ${zone}`;
}

/**
 * 'Air temperature in °F, observed 12:15 to 12:55 PM MST.' The stations do not report at the
 * same minute (a monitor's hourly reading arrives about an hour late), so the stamp gives the
 * oldest and newest times on show rather than one that would be true of a single town.
 */
export function stampLabel(readings) {
    const times = readings.map((reading) => Date.parse(reading.time)).filter(Number.isFinite).sort((a, b) => a - b);
    if (times.length === 0) return 'No current temperature from the Basin’s stations.';
    const first = clockParts(times[0]);
    const last = clockParts(times.at(-1));
    // "12:15 to 12:55 PM", but "11:40 AM to 12:20 PM" across noon.
    const samePeriod = first.clock.slice(-2) === last.clock.slice(-2);
    const span = first.clock === last.clock ? last.clock
        : `${samePeriod ? first.clock.slice(0, -3) : first.clock} to ${last.clock}`;
    return `Air temperature in °F, observed ${span} ${last.zone}.`;
}

function draw(readings) {
    const list = document.getElementById('town-temps');
    const stamp = document.getElementById('town-temps-stamp');
    if (!list || !stamp) return;
    list.replaceChildren(...readings.map((reading) => {
        const item = document.createElement('li');
        item.className = 'town-temp';
        item.title = `${reading.station} (${reading.stid}), observed ${clockLabel(reading.time)}`;
        const name = document.createElement('span');
        name.className = 'town-temp-name';
        name.textContent = reading.town;
        const value = document.createElement('span');
        value.className = 'town-temp-value';
        value.textContent = temperatureLabel(reading.tempF);
        item.append(name, ' ', value);
        return item;
    }));
    list.hidden = readings.length === 0;
    stamp.textContent = stampLabel(readings);
}

async function loadCurrent() {
    try {
        const name = await getLatestFilename('map_obs_', 'observations');
        const res = await fetch(`/api/static/observations/${name}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`${name}: ${res.status}`);
        draw(townTemperatures(await res.json(), Date.now()));
    } catch (err) {
        console.warn('homepage: current temperatures unavailable', err);
        const list = document.getElementById('town-temps');
        const stamp = document.getElementById('town-temps-stamp');
        if (list) {
            list.replaceChildren();
            list.hidden = true;
        }
        if (stamp) stamp.textContent = 'The latest observations are not available right now.';
    }
}

if (typeof document !== 'undefined' && document.querySelector('body[data-page-type="index"]')) {
    loadCurrent();
    setInterval(loadCurrent, REFRESH_MS);
}
