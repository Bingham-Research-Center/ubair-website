// The 7-day ozone chart under the Live AQ map, and the small trend in each ozone station's
// popup (John, 14 Dec 2026). It reads CHPC's newest `ozone_week_*.json` (P40) and draws one
// station at a time: the hourly readings as dots, the rolling 8-hour average as a line, over the
// EPA's 8-hour ozone bands. The ‹ and › buttons step through the stations.
//
// The page is a fixed, full-screen map, so the chart sits in a panel docked under it, above the
// footer. When the panel opens the map shrinks to sit on it, so nothing is covered.
//
// Nothing shows until a file arrives: no panel, no trend in a popup. A missing hour is a gap.
// Drawn by hand in SVG through chartStack.js, as on /forecast_weather and /aviation.

import { drawStack } from './chartStack.js';
import { getOzoneBand, OZONE_BANDS } from './mapUtils.js';
import { mountainClock, mountainDateKey, mountainDay, mountainHour, mountainWeekday } from './mountainTime.js';
import { drawAtWidth, svg, svgText, ticksBetween } from './svgKit.js';
import {
    AVERAGE_HOURS, HOUR_MS, averageWords, chartTop, dailyPeaks, readOzoneWeek, sparkline,
    stationOrder, stationWeek,
} from './ozoneWeek.js';

const PREFIX = 'ozone_week_';
const NARROW_PX = 560;
// The newest hour is "late" past this: readings arrive 25 to 90 minutes after their hour.
const LATE_AFTER_MS = 3 * HOUR_MS;

const SHORT_BAND = { good: 'Good', moderate: 'Moderate', sensitive: 'Sensitive groups', unhealthy: 'Unhealthy', 'very-unhealthy': 'Very unhealthy', hazardous: 'Hazardous' };

const $ = (id) => document.getElementById(id);

/**
 * Sets up the panel. `nameOf(stid)` gives a station's map name; `preferred` is the order to step
 * through (the homepage's stations first). Returns `{ refresh, trendFor, open, namesChanged }`.
 */
export function createOzoneWeek({ map, preferred = [], nameOf = () => null, onWeek = () => {} }) {
    const panel = $('aq-week');
    if (!panel) return { refresh: async () => {}, trendFor: () => null, open: () => {}, namesChanged: () => {} };

    const chartBox = $('aq-week-chart');
    const readout = $('aq-week-readout');
    const stationLabel = $('aq-week-station');
    const position = $('aq-week-position');
    const source = $('aq-week-source');
    const tableBody = $('aq-week-table')?.querySelector('tbody');

    let week = null;
    let file = null;
    let order = [];
    let current = null;
    let redraw = null;

    const name = (stid) => nameOf(stid) || week?.stations.find((s) => s.stid === stid)?.name || stid;

    // ── the panel's place on the page ─────────────────────────────────────────────────────
    const body = document.body;
    const footerHeight = () => document.querySelector('.main-footer')?.offsetHeight ?? 0;
    const place = () => {
        const shown = !panel.hidden;
        body.style.setProperty('--aq-footer-h', `${footerHeight()}px`);
        body.style.setProperty('--aq-week-h', shown ? `${panel.offsetHeight}px` : '0px');
        body.classList.toggle('aq-week-shown', shown);
        body.classList.toggle('aq-week-open', shown && panel.open);
        // Leaflet measures its box once; tell it the box changed.
        requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    };
    if (typeof ResizeObserver !== 'undefined') {
        const watch = new ResizeObserver(place);
        watch.observe(panel);
        // The footer arrives after the page (loadFooter.js); watch for it once.
        const seen = new MutationObserver(() => {
            const footer = document.querySelector('.main-footer');
            if (!footer) return;
            watch.observe(footer);
            seen.disconnect();
        });
        seen.observe(body, { childList: true, subtree: true });
    }
    panel.addEventListener('toggle', () => {
        place();
        if (panel.open) draw();
    });

    // ── stepping through the stations ─────────────────────────────────────────────────────
    const step = (by) => {
        if (order.length === 0) return;
        const i = Math.max(0, order.indexOf(current));
        current = order[(i + by + order.length) % order.length];
        draw();
    };
    $('aq-week-prev')?.addEventListener('click', () => step(-1));
    $('aq-week-next')?.addEventListener('click', () => step(1));
    panel.addEventListener('keydown', (event) => {
        if (event.target.closest?.('summary, table')) return;
        if (event.key === 'ArrowLeft') { step(-1); event.preventDefault(); }
        if (event.key === 'ArrowRight') { step(1); event.preventDefault(); }
    });

    // ── drawing ───────────────────────────────────────────────────────────────────────────
    function draw() {
        const series = current ? stationWeek(week, current) : null;
        if (!series) return;
        const label = name(current);
        stationLabel.textContent = label;
        position.textContent = `${order.indexOf(current) + 1} of ${order.length}`;
        drawTable(series);
        drawSource(series);
        readout.textContent = 'Point at the chart, or tap it, for one hour.';
        if (!panel.open) return;
        redraw = redraw ?? drawAtWidth(chartBox, (width) => drawChart(stationWeek(week, current), width));
        redraw();
    }

    function drawChart(series, width) {
        if (!series) return;
        const narrow = width < NARROW_PX;
        const top = chartTop(series);
        const times = series.times;
        const label = name(series.stid);
        drawStack({
            box: chartBox,
            width,
            times,
            className: 'ozone-week-chart',
            ariaLabel: `Ozone at ${label} over the last 7 days: the hourly readings and the 8-hour average, in ppb, over the EPA's 8-hour ozone categories.`,
            ticks: dayTicks(times, narrow),
            panels: [{
                title: 'Ozone, ppb',
                height: narrow ? 150 : 190,
                domain: [0, top],
                ticks: ticksBetween(0, top, 20),
                tickLabel: String,
                draw: ({ group, x, y, left, right }) => drawMarks(group, series, { x, y, left, right, top, narrow }),
            }],
            onPoint: (index) => {
                readout.textContent = index === null ? 'Point at the chart, or tap it, for one hour.' : hourWords(series, index);
            },
        });
    }

    function drawMarks(group, series, { x, y, left, right, top, narrow }) {
        // The EPA's 8-hour bands, faint, with their names at the right edge where there is room.
        for (const band of OZONE_BANDS) {
            if (band.min >= top) break;
            const high = Math.min(Number.isFinite(band.max) ? band.max + 1 : top, top);
            const y0 = y(band.min);
            const y1 = y(high);
            group.append(svg('rect', { class: 'ozone-band aq-status', 'data-status': band.key, x: left, y: y1, width: right - left, height: y0 - y1 }));
            if (y0 - y1 >= 14) {
                group.append(svgText(SHORT_BAND[band.key], { class: 'ozone-band-label', x: right - 4, y: y1 + 11, 'text-anchor': 'end' }));
            }
        }

        // Midnight, Mountain time: a faint line between the days.
        series.times.forEach((t, i) => {
            if (i > 0 && mountainDateKey(t) !== mountainDateKey(series.times[i - 1])) {
                group.append(svg('line', { class: 'ozone-day', x1: x(t), x2: x(t), y1: y(top), y2: y(0) }));
            }
        });

        // Under the 8-hour average: the same colour, mostly see-through. One shape a run, so a
        // gap stays a gap.
        const runs = [];
        series.average.forEach((entry, i) => {
            if (!entry) return;
            const last = runs.at(-1);
            if (last && last.at(-1) === i - 1) last.push(i); else runs.push([i]);
        });
        for (const run of runs) {
            const line = run.map((i) => `${x(series.times[i]).toFixed(1)} ${y(Math.min(series.average[i].mean, top)).toFixed(1)}`);
            const base = `${x(series.times[run.at(-1)]).toFixed(1)} ${y(0).toFixed(1)} L${x(series.times[run[0]]).toFixed(1)} ${y(0).toFixed(1)}`;
            group.append(svg('path', { class: 'ozone-average-area', d: `M${line.join(' L')} L${base} Z` }));
        }

        // The hourly readings: small dots, so the line stays the thing to read.
        const r = narrow ? 1.4 : 1.8;
        series.hourly.forEach((value, i) => {
            if (value === null) return;
            group.append(svg('circle', { class: 'ozone-hourly', cx: x(series.times[i]).toFixed(1), cy: y(Math.min(value, top)).toFixed(1), r }));
        });

        // The 8-hour average, broken where there is none.
        for (const run of runs) {
            const d = run.map((i, k) => `${k === 0 ? 'M' : 'L'}${x(series.times[i]).toFixed(1)} ${y(Math.min(series.average[i].mean, top)).toFixed(1)}`).join(' ');
            group.append(svg('path', { class: 'ozone-average', d: run.length === 1 ? `${d} h0.1` : d }));
        }
    }

    // A label for each day, at its noon: "Mon 8", or "Mon" on a phone.
    function dayTicks(times, narrow) {
        const ticks = [];
        times.forEach((t, i) => {
            if (mountainHour(t) === 12 && i > 2 && i < times.length - 3) {
                ticks.push({ t, text: narrow ? mountainWeekday(t) : mountainDay(t), anchor: 'middle' });
            }
        });
        return ticks;
    }

    function hourWords(series, i) {
        const t = series.times[i];
        const when = `${mountainWeekday(t)} ${mountainClock(t)}`;
        const reading = series.hourly[i] === null ? 'no reading' : `reading ${Math.round(series.hourly[i])} ppb`;
        const entry = series.average[i];
        const average = entry ? `8-hour average ${averageWords(entry)} (${getOzoneBand(entry.mean).label})` : 'no 8-hour average';
        return `${when}: ${reading} · ${average}`;
    }

    function drawSource(series) {
        let newest = -1;
        series.hourly.forEach((value, i) => { if (value !== null) newest = i; });
        const lastAt = newest >= 0 ? series.times[newest] : null;
        const late = lastAt !== null && Date.now() - lastAt > LATE_AFTER_MS;
        source.classList.toggle('is-stale', late);
        source.textContent = [
            lastAt === null ? 'No reading this week.' : `Hourly readings to ${mountainWeekday(lastAt)} ${mountainClock(lastAt)} MT${late ? ', more than 3 hours ago' : ''}, from Synoptic through CHPC.`,
            `The 8-hour average is worked out here: the mean of the hours with a reading among the ${AVERAGE_HOURS} ending at each hour. EPA's own rule wants 6 of the 8, so each average says how many it stands on.`,
            'Colours: the EPA’s 8-hour ozone categories.',
        ].join(' ');
    }

    function drawTable(series) {
        if (!tableBody) return;
        tableBody.replaceChildren(...dailyPeaks(series).map((day) => {
            const row = document.createElement('tr');
            const cells = [
                day.label,
                day.hourly === null ? '—' : `${Math.round(day.hourly)} ppb`,
                day.average === null ? '—' : averageWords({ mean: day.average, count: day.count }),
            ];
            for (const [k, text] of cells.entries()) {
                const cell = document.createElement(k === 0 ? 'th' : 'td');
                if (k === 0) cell.scope = 'row';
                cell.textContent = text;
                row.append(cell);
            }
            return row;
        }));
    }

    // ── the file ──────────────────────────────────────────────────────────────────────────
    function setWeek(next) {
        week = next;
        order = week ? stationOrder(week.stations, preferred, name) : [];
        if (!order.includes(current)) current = order[0] ?? null;
        panel.hidden = !week || order.length === 0;
        place();
        draw();
        onWeek(week);
    }

    /** Asks for the newest file and loads it when it is new. No file: no panel, no trend. */
    async function refresh() {
        const asked = await fetch(`/api/latest/observations?prefix=${PREFIX}`, { cache: 'no-store' }).catch(() => null);
        if (!asked?.ok) return;
        const { filename } = await asked.json().catch(() => ({}));
        if (!filename) {
            if (week) setWeek(null);
            file = null;
            return;
        }
        if (filename === file) return;
        const got = await fetch(`/api/static/observations/${encodeURIComponent(filename)}`).catch(() => null);
        const read = got?.ok ? readOzoneWeek(await got.json().catch(() => null)) : null;
        if (!read) return;
        file = filename;
        setWeek(read);
    }

    /** The popup's trend for a station: `{ stid, d }`, or null when the file has none. */
    function trendFor(stid) {
        const series = stationWeek(week, stid);
        if (!series) return null;
        const d = sparkline(series);
        return d ? { stid, d } : null;
    }

    /** Opens the panel on one station, from its popup's trend. */
    function open(stid) {
        if (!order.includes(stid)) return;
        current = stid;
        if (panel.open) draw(); else panel.open = true;
        panel.querySelector('summary')?.focus({ preventScroll: true });
    }

    /** The map's station names have changed: order and label the stations by them again. */
    function namesChanged() {
        if (!week) return;
        order = stationOrder(week.stations, preferred, name);
        draw();
    }

    return { refresh, trendFor, open, namesChanged };
}
