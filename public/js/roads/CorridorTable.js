import { buildRouteForecastSummary, HRRR_HAZARD_LEVELS } from './HRRRForecastModel.js';
import { toMph } from '../met.js';

// The forecast columns are the model hours still ahead that fall nearest these, counted from now.
const AHEAD_HOURS = [1, 3, 6, 12];
const LEVELS = { unavailable: -1, clear: 0, caution: 1, danger: 2 };
const LEVEL_LABELS = { unavailable: 'No data', clear: 'Clear', caution: 'Caution', danger: 'Hazard' };
// The colour the shared rule gave UDOT's report (server/roadConditionRules.js), as a table level.
const REPORT_LEVELS = { red: 'danger', yellow: 'caution', green: 'clear' };
// The kinds of report, worst first, as the homepage tile ranks them: a copy of ROAD_KINDS in
// server/roadConditionRules.js, which the browser cannot load. A test holds the two together.
export const KIND_ORDER = ['closed', 'ice', 'snow-covered', 'restriction', 'snow', 'wet', 'dry', 'unknown'];
const noData = description => ({ level: 'unavailable', text: 'No data', ...(description && { description }) });
const roadKey = value => String(value).toLowerCase().replace(/[^a-z0-9]/g, '');
const clockHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', hour: 'numeric' });

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

/**
 * The four forecast columns, each named by its clock time. Hours counted from the model's
 * start ("+1h") were in the past once a run was an hour or two old.
 */
export function forecastColumns(forecast, now = Date.now()) {
    const ahead = (forecast?.valid_times || [])
        .map((validTime, index) => ({
            hour: Number(forecast.forecast_hours[index]), validTime,
            hoursAhead: (Date.parse(validTime) - now) / 3600000
        }))
        .filter(period => period.hoursAhead > 0);
    const columns = [];
    AHEAD_HOURS.forEach(target => {
        const nearest = ahead.filter(period => !columns.includes(period))
            .sort((a, b) => Math.abs(a.hoursAhead - target) - Math.abs(b.hoursAhead - target))[0];
        if (nearest) columns.push(nearest);
    });
    return columns.sort((a, b) => a.hoursAhead - b.hoursAhead)
        .map(({ hour, validTime }) => ({ hour, validTime, label: clockHour.format(new Date(validTime)) }));
}

export function forecastStatus(period) {
    const hazard = period?.hazard;
    if (!hazard || hazard.level === 'unavailable') return noData();
    const reason = hazard.reason || '';
    let text = 'Clear';
    if (/wind gust/i.test(reason)) {
        const gust = period.worstPoint?.forecast.wind_gust ?? period.metrics?.maxWindGust;
        text = Number.isFinite(gust)
            ? `Gusts ${Math.round(unitsSystem.isMetric ? gust * 3.6 : toMph(gust, 'm/s'))} ${unitsSystem.isMetric ? 'km/h' : 'mph'}`
            : 'Strong gusts';
    } else if (/heavy snow/i.test(reason)) text = 'Heavy snow';
    else if (/freezing precipitation/i.test(reason)) text = 'Freezing precipitation';
    else if (/snow/i.test(reason) || period.metrics?.precipitationTypes?.includes('snow') && /freezing/i.test(reason)) text = 'Snow likely';
    else if (/freezing/i.test(reason)) text = 'Wintry precipitation';
    else if (/visibility/i.test(reason)) text = 'Low visibility';
    else if (/precipitation/i.test(reason)) text = 'Heavy precipitation';
    return { level: hazard.level, text, description: reason };
}

/** One stretch as UDOT reported it: UDOT's own surface word, at the level the shared rule gave it. */
export function stretchStatus(stretch) {
    const level = REPORT_LEVELS[stretch.udot?.condition];
    if (!level) return noData(stretch.name);
    const word = String(stretch.roadCondition ?? '').trim();
    const text = stretch.udot.kind === 'closed' ? 'Road closed'
        : word ? word.charAt(0).toUpperCase() + word.slice(1) : stretch.udot.status;
    return { level, text, description: stretch.name };
}

/**
 * "Now" is the worst of UDOT's reports on the route, by kind as the homepage tile ranks them
 * (a closure, then ice, then snow cover), so the row and the tile name the same stretch.
 * Nothing is worked out from a temperature.
 */
export function currentStatus(stretches, events, reported) {
    if (events.some(event => event.isFullClosure)) return { level: 'danger', text: 'Road closed' };
    if (!reported) return noData();
    if (!stretches.length) return { level: 'unavailable', text: 'No UDOT report' };
    const rank = stretch => {
        const index = KIND_ORDER.indexOf(stretch.udot?.kind);
        return index < 0 ? KIND_ORDER.length : index;
    };
    return stretchStatus([...stretches].sort((a, b) => rank(a) - rank(b))[0]);
}

export function incidentStatus(events, available) {
    if (!available) return noData();
    if (!events.length) return { level: 'clear', text: 'None reported' };
    const closures = events.filter(event => event.isFullClosure);
    if (closures.length) return {
        level: 'danger', text: closures.length === events.length
            ? `${events.length} closure${events.length === 1 ? '' : 's'}` : `${events.length} incidents`
    };
    const roadwork = events.every(event => /construction|roadwork|maintenance/i.test(event.eventType || ''));
    return { level: 'caution', text: `${events.length} ${roadwork ? 'roadwork' : events.length === 1 ? 'incident' : 'incidents'}` };
}

/**
 * One row for each major Basin route UDOT reports on (the server marks those stretches with
 * `majorRoute`: the roads the homepage tile counts), and one for each group of points in the
 * forecast file. No road is listed that neither feed names.
 *
 * `data` is `{ roads, events }`: the answers of /api/road-weather and /api/traffic-events,
 * each null when its request failed.
 */
export function buildCorridorRows(data, forecast, now = Date.now()) {
    const reported = Array.isArray(data?.roads?.segments) && data.roads.status !== 'unavailable';
    const feed = data?.events;
    const incidentsKnown = Array.isArray(feed?.events) && feed.success !== false;
    const columns = forecastColumns(forecast, now);

    const rows = new Map();
    const rowFor = (id, name) => rows.get(id) || rows.set(id, { id, name, stretches: [] }).get(id);
    (reported ? data.roads.segments : []).forEach(stretch => {
        if (stretch.majorRoute) rowFor(roadKey(stretch.majorRoute), stretch.majorRoute).stretches.push(stretch);
    });
    Object.entries(forecast?.routes || {}).forEach(([id, route]) => {
        rowFor(roadKey(id), route.name || id).forecastId = id;
    });

    return [...rows.values()].map(({ id, name, stretches, forecastId }) => {
        // An incident reaches a row by the route the server read from it, never by a keyword.
        const highway = /^(us|sr|i)\d+$/.test(id);
        const events = (incidentsKnown ? feed.events : []).filter(event => {
            if (!event.majorRoute || roadKey(event.majorRoute) !== id) return false;
            const start = Date.parse(event.startDate);
            const end = Date.parse(event.plannedEndDate);
            // Undated reports remain visible; explicit future/expired windows do not.
            return (!Number.isFinite(start) || start <= now) && (!Number.isFinite(end) || end >= now);
        });
        const route = forecastId ? forecast.routes[forecastId] : null;
        const summary = route
            ? buildRouteForecastSummary({ ...forecast, routes: { [id]: route } }, id, columns.map(column => column.hour))
            : null;
        const periods = AHEAD_HOURS.map((_, index) => {
            const column = columns[index];
            return (column && summary?.periods.find(period => period.hour === column.hour)) || {
                hour: column?.hour ?? null, validTime: column?.validTime ?? null,
                hazard: { level: 'unavailable', reason: 'No forecast for this road and hour', ...HRRR_HAZARD_LEVELS.unavailable }
            };
        });
        // With UDOT's incident feed down, the last list it sent still shows; a row with nothing
        // in that list is not known to be clear.
        const incidents = !highway
            ? noData('Incidents are matched to a highway. For local roads see the advisories below.')
            : incidentStatus(events, incidentsKnown && !(feed.feedUnavailable === true && !events.length));
        return {
            road: { id, name }, stretches, events, periods,
            now: currentStatus(stretches, events, reported),
            incidents,
            pointNames: [...new Set(route?.waypoints.map(point => point.name) || [])]
        };
    }).sort((a, b) => LEVELS[b.now.level] - LEVELS[a.now.level]);
}

function statusLabel(status) {
    const label = element('span', 'corridor-status');
    const dot = element('span', `corridor-status-dot is-${status.level}`);
    dot.setAttribute('aria-hidden', 'true');
    label.append(dot, element('span', 'corridor-sr-only', `${LEVEL_LABELS[status.level]}: `), element('span', '', status.text));
    if (status.description) label.title = status.description;
    return label;
}

export class CorridorTable {
    constructor(renderForecastCard) {
        this.body = document.getElementById('corridor-summary-body');
        this.hourHeadings = [...document.querySelectorAll('[data-corridor-hour]')];
        this.renderForecastCard = renderForecastCard;
        this.data = null;
        this.forecast = null;
        this.expanded = new Set();
        this.handleClick = event => {
            const row = event.target.closest('[data-corridor-row]');
            if (row) this.toggle(row.dataset.corridorRow);
        };
    }

    async init() {
        if (!this.body) return;
        this.body.addEventListener('click', this.handleClick);
        await this.refresh();
    }

    /**
     * Road reports and incidents, asked for separately so one failing does not blank the other.
     * `refresh: true` is the page's five-minute timer: "Now" and "Incidents" were read once, at
     * page load, while the forecast columns beside them kept refreshing.
     */
    async refresh({ refresh = false } = {}) {
        if (!this.body) return;
        const [roads, events] = await Promise.allSettled([
            roadWeatherDataCache.getData({ refresh }),
            fetch('/api/traffic-events').then(response => response.json())
        ]);
        this.data = { roads: roads.value ?? null, events: events.value ?? null };
        this.render();
    }

    setForecast(forecast) {
        this.forecast = forecast;
        this.render();
    }

    toggle(id) {
        if (this.expanded.has(id)) this.expanded.delete(id);
        else this.expanded.add(id);
        const expanded = this.expanded.has(id);
        document.getElementById(`corridor-toggle-${id}`).setAttribute('aria-expanded', String(expanded));
        document.getElementById(`corridor-detail-${id}`).hidden = !expanded;
    }

    render() {
        // "Loading" stays until the road reports and incidents have answered, or failed.
        if (!this.body || !this.data) return;
        const focusedId = this.body.contains(document.activeElement) ? document.activeElement.id : null;
        const now = Date.now();
        const columns = forecastColumns(this.forecast, now);
        this.hourHeadings.forEach((heading, index) => { heading.textContent = columns[index]?.label ?? 'Forecast'; });
        const rows = buildCorridorRows(this.data, this.forecast, now);
        if (rows.length) {
            this.body.replaceChildren(...rows.flatMap(row => this.createRows(row)));
        } else {
            const cell = element('td', '', 'No road report or forecast is available just now.');
            cell.colSpan = 7;
            const row = element('tr');
            row.append(cell);
            this.body.replaceChildren(row);
        }
        if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
    }

    createRows(data) {
        const { road, now, incidents, periods } = data;
        const row = element('tr', 'corridor-row');
        row.dataset.corridorRow = road.id;
        const heading = element('th');
        heading.scope = 'row';
        const button = element('button', 'corridor-toggle');
        button.type = 'button';
        button.id = `corridor-toggle-${road.id}`;
        button.setAttribute('aria-expanded', String(this.expanded.has(road.id)));
        button.setAttribute('aria-controls', `corridor-detail-${road.id}`);
        const chevron = element('span', 'corridor-chevron', '›');
        chevron.setAttribute('aria-hidden', 'true');
        button.append(chevron, element('span', '', road.name));
        heading.append(button);
        row.append(heading);
        [now, ...periods.map(forecastStatus), incidents].forEach(status => {
            const cell = element('td');
            cell.append(statusLabel(status));
            row.append(cell);
        });

        const detailRow = element('tr', 'corridor-detail-row');
        detailRow.id = `corridor-detail-${road.id}`;
        detailRow.hidden = !this.expanded.has(road.id);
        const detailCell = element('td');
        detailCell.colSpan = 7;
        const detail = element('div', 'corridor-detail');
        detail.setAttribute('role', 'region');
        detail.setAttribute('aria-labelledby', button.id);
        detail.append(element('h3', '', road.name));

        if (data.pointNames.length) {
            const grid = element('div', 'hrrr-period-grid');
            grid.setAttribute('role', 'list');
            grid.setAttribute('aria-label', `${road.name} HRRR forecast details`);
            periods.forEach(period => {
                const card = this.renderForecastCard(period);
                card.querySelector('.hrrr-period-hazard').replaceChildren(statusLabel(forecastStatus(period)));
                grid.append(card);
            });
            detail.append(grid, element('p', 'corridor-point-note', `Model locations: ${data.pointNames.join(', ')}.`));
        }
        if (data.stretches.length) detail.append(...this.stretchDetails(data.stretches));
        if (data.events.length) {
            const event = data.events[0];
            const description = String(event.description || event.message || event.eventType || 'Traffic incident');
            const summary = description.length > 120 ? `${description.slice(0, 117).trimEnd()}…` : description;
            const note = element('p', 'corridor-incident-note', `${summary} · ${formatUDOTReportAge(event)}. `);
            const link = element('a', '', 'View travel advisories');
            link.href = '#travel-advisories';
            note.append(link);
            detail.append(note);
        }
        detailCell.append(detail);
        detailRow.append(detailCell);
        return [row, detailRow];
    }

    /** Each stretch UDOT reports on the route, in UDOT's words, and when the newest was sent. */
    stretchDetails(stretches) {
        const list = element('dl', 'corridor-current-details');
        stretches.forEach(stretch => {
            const status = stretchStatus(stretch);
            const restriction = String(stretch.restriction ?? '').trim();
            const restricted = restriction && restriction.toLowerCase() !== 'none' && stretch.udot?.kind !== 'closed';
            const item = element('div');
            const value = element('dd');
            value.append(statusLabel({ ...status, text: restricted ? `${status.text}, ${restriction.toLowerCase()}` : status.text }));
            item.append(element('dt', '', stretch.name), value);
            list.append(item);
        });
        const times = stretches.map(stretch => Date.parse(stretch.lastUpdated)).filter(Number.isFinite);
        const age = formatUDOTReportAge({
            cached: stretches.some(stretch => stretch.cached),
            lastUpdated: times.length ? new Date(Math.max(...times)).toISOString() : null
        });
        return [list, element('p', 'corridor-point-note', `${age}.`)];
    }

    destroy() {
        this.body?.removeEventListener('click', this.handleClick);
    }
}
