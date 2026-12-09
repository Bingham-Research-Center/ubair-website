/**
 * Pure helpers for turning the reduced HRRR road forecast into conservative
 * road-weather guidance. These functions intentionally describe atmospheric
 * hazards, not observed pavement conditions.
 */

export const HRRR_HAZARD_LEVELS = Object.freeze({
    unavailable: Object.freeze({ severity: -1, label: 'Unavailable', color: '#64748b' }),
    clear: Object.freeze({ severity: 0, label: 'Low concern', color: '#16a34a' }),
    caution: Object.freeze({ severity: 1, label: 'Use caution', color: '#d97706' }),
    danger: Object.freeze({ severity: 2, label: 'High concern', color: '#dc2626' })
});

const DEFAULT_DISPLAY_HOURS = Object.freeze([1, 3, 6, 12]);
// The road each corridor in the forecast runs along, by the route name the road report gives
// its stretches. Only these are drawn as lines. The file's other groups are places, not stops along one road: its "us191" is
// Vernal, Maeser, Ouray (25 km from any road reported on) and a point 19 km off US-191.
export const FORECAST_CORRIDOR_ROADS = Object.freeze({ us40: 'US-40' });
// Two stretches of a road meet where their ends are this near.
const ROAD_JOIN_LIMIT_KM = 1;

function finiteNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function valueAt(values, index) {
    if (!Array.isArray(values) || index < 0 || index >= values.length) return null;
    return values[index];
}

function normalizePrecipType(value) {
    return String(value || 'none').trim().toLowerCase().replaceAll('_', ' ');
}

function summarizeNumericValues(values, method) {
    const finiteValues = values.map(finiteNumber).filter(value => value !== null);
    return finiteValues.length > 0 ? Math[method](...finiteValues) : null;
}

/**
 * Accept either the API wrapper ({ success, forecast }) or the forecast body.
 * Throws for malformed payloads so callers can render a truthful unavailable state.
 */
export function normalizeHRRRForecastResponse(payload) {
    const isApiWrapper = payload && Object.prototype.hasOwnProperty.call(payload, 'success');
    const forecast = isApiWrapper ? payload.forecast : payload;

    if (!forecast || typeof forecast !== 'object') {
        throw new TypeError('HRRR forecast payload is missing');
    }
    if (!Array.isArray(forecast.forecast_hours) || forecast.forecast_hours.length === 0) {
        throw new TypeError('HRRR forecast hours are missing');
    }
    if (!Array.isArray(forecast.valid_times) || forecast.valid_times.length !== forecast.forecast_hours.length) {
        throw new TypeError('HRRR valid times do not match forecast hours');
    }
    if (!forecast.routes || typeof forecast.routes !== 'object' || Object.keys(forecast.routes).length === 0) {
        throw new TypeError('HRRR road routes are missing');
    }

    return forecast;
}

/**
 * Convert a route waypoint's parallel forecast arrays into one hourly record.
 */
export function getWaypointForecastAtIndex(waypoint, index, validTime = null) {
    const values = waypoint?.forecasts || {};

    return {
        valid_time: validTime,
        temp_2m: finiteNumber(valueAt(values.temp_2m, index)),
        wind_speed_10m: finiteNumber(valueAt(values.wind_speed_10m, index)),
        wind_gust: finiteNumber(valueAt(values.wind_gust, index)),
        visibility: finiteNumber(valueAt(values.visibility, index)),
        precip_1hr: finiteNumber(valueAt(values.precip_1hr, index)),
        precip_type: normalizePrecipType(valueAt(values.precip_type, index)),
        snow_depth: finiteNumber(valueAt(values.snow_depth, index)),
        cloud_cover: finiteNumber(valueAt(values.cloud_cover, index)),
        rh_2m: finiteNumber(valueAt(values.rh_2m, index))
    };
}

/**
 * Classify modeled atmospheric hazards using deliberately conservative labels.
 * HRRR does not provide observed pavement temperature in this feed.
 */
export function classifyRoadHazard(forecast = {}) {
    const temp = finiteNumber(forecast.temp_2m);
    const precip = finiteNumber(forecast.precip_1hr) ?? 0;
    const visibility = finiteNumber(forecast.visibility);
    const gust = finiteNumber(forecast.wind_gust);
    const precipType = normalizePrecipType(forecast.precip_type);
    const candidates = [];

    const addCandidate = (level, reason) => {
        candidates.push({ level, reason, ...HRRR_HAZARD_LEVELS[level] });
    };

    const freezingType = precipType.includes('freez') || precipType.includes('ice') || precipType.includes('sleet');
    const snowType = precipType.includes('snow');

    if (freezingType) {
        addCandidate('danger', 'Freezing precipitation signal');
    } else if (temp !== null && temp <= 0 && precip > 0) {
        addCandidate('danger', 'Below freezing with precipitation');
    } else if (temp !== null && temp <= 2 && precip > 0) {
        addCandidate('caution', 'Near freezing with precipitation');
    }

    if (snowType && precip >= 2) {
        addCandidate('danger', 'Heavy snow signal');
    } else if (snowType && precip > 0) {
        addCandidate('caution', 'Snow signal');
    }

    if (visibility !== null && visibility < 0.4) {
        addCandidate('danger', 'Visibility below 0.25 mi');
    } else if (visibility !== null && visibility < 1.6) {
        addCandidate('caution', 'Visibility below 1 mi');
    }

    if (gust !== null && gust >= 20) {
        addCandidate('danger', 'Wind gusts above 45 mph');
    } else if (gust !== null && gust >= 13.4) {
        addCandidate('caution', 'Wind gusts above 30 mph');
    }

    if (precip >= 7.6) {
        addCandidate('danger', 'Very heavy precipitation');
    } else if (precip >= 2.5) {
        addCandidate('caution', 'Heavy precipitation');
    }

    const hasAtmosphericData = [temp, visibility, gust].some(value => value !== null) || precip > 0 || precipType !== 'none';
    if (!hasAtmosphericData) {
        return { level: 'unavailable', reason: 'Forecast values unavailable', ...HRRR_HAZARD_LEVELS.unavailable };
    }

    if (candidates.length === 0) {
        return { level: 'clear', reason: 'No modeled weather hazard', ...HRRR_HAZARD_LEVELS.clear };
    }

    candidates.sort((a, b) => b.severity - a.severity);
    return candidates[0];
}

/**
 * Select the requested forecast hours while preserving the actual available hour.
 */
export function selectForecastDisplayIndices(forecastHours, requestedHours = DEFAULT_DISPLAY_HOURS) {
    if (!Array.isArray(forecastHours) || forecastHours.length === 0) return [];

    const numericHours = forecastHours.map(finiteNumber);
    const selected = [];
    const usedIndices = new Set();

    requestedHours.forEach(requestedHour => {
        let bestIndex = -1;
        let bestDistance = Infinity;

        numericHours.forEach((hour, index) => {
            if (hour === null || usedIndices.has(index)) return;
            const distance = Math.abs(hour - requestedHour);
            if (distance < bestDistance) {
                bestDistance = distance;
                bestIndex = index;
            }
        });

        if (bestIndex >= 0) {
            usedIndices.add(bestIndex);
            selected.push({ index: bestIndex, hour: numericHours[bestIndex] });
        }
    });

    return selected.sort((a, b) => a.hour - b.hour);
}

// How far ahead of the clock, in hours, the page looks: the corridor table has a column for
// each and the map an hour button.
export const AHEAD_HOURS = DEFAULT_DISPLAY_HOURS;
const clockHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', hour: 'numeric' });

/**
 * The hours of a run still ahead of the clock that fall nearest `AHEAD_HOURS` from now, each
 * named by its clock time. Hours counted from the model's start ("+1h") were in the past once
 * a run was an hour or two old.
 */
export function forecastColumns(forecast, now = Date.now()) {
    const ahead = (forecast?.valid_times || [])
        .map((validTime, index) => ({
            index, hour: Number(forecast.forecast_hours[index]), validTime,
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
        .map(({ index, hour, validTime }) => ({ index, hour, validTime, label: clockHour.format(new Date(validTime)) }));
}

/**
 * Find the worst modeled atmospheric hazard across one route for one hour.
 */
export function summarizeRouteAtIndex(route, index, validTime = null) {
    const waypointSummaries = (route?.waypoints || []).map(waypoint => {
        const forecast = getWaypointForecastAtIndex(waypoint, index, validTime);
        return {
            name: waypoint.name || 'Forecast point',
            lat: finiteNumber(waypoint.lat),
            lon: finiteNumber(waypoint.lon),
            elevation_m: finiteNumber(waypoint.elevation_m),
            forecast,
            hazard: classifyRoadHazard(forecast)
        };
    });

    if (waypointSummaries.length === 0) {
        return {
            routeName: route?.name || 'Route',
            validTime,
            hazard: { level: 'unavailable', reason: 'Route forecast unavailable', ...HRRR_HAZARD_LEVELS.unavailable },
            worstPoint: null,
            waypoints: []
        };
    }

    const ranked = [...waypointSummaries].sort((a, b) => b.hazard.severity - a.hazard.severity);
    const worstPoint = ranked[0];
    const precipitationTypes = [...new Set(waypointSummaries
        .map(point => point.forecast.precip_type)
        .filter(type => type && type !== 'none'))];

    return {
        routeName: route.name || 'Route',
        validTime,
        hazard: worstPoint.hazard,
        worstPoint,
        waypoints: waypointSummaries,
        metrics: {
            minTemperature: summarizeNumericValues(waypointSummaries.map(point => point.forecast.temp_2m), 'min'),
            maxWindGust: summarizeNumericValues(waypointSummaries.map(point => point.forecast.wind_gust), 'max'),
            minVisibility: summarizeNumericValues(waypointSummaries.map(point => point.forecast.visibility), 'min'),
            maxPrecipitation: summarizeNumericValues(waypointSummaries.map(point => point.forecast.precip_1hr), 'max'),
            precipitationTypes
        }
    };
}

/**
 * Build the compact +1/+3/+6/+12 route summary used by the page.
 */
export function buildRouteForecastSummary(forecast, routeId, requestedHours = DEFAULT_DISPLAY_HOURS) {
    const route = forecast?.routes?.[routeId];
    if (!route) return null;

    const selections = selectForecastDisplayIndices(forecast.forecast_hours, requestedHours);
    const periods = selections.map(selection => ({
        ...selection,
        ...summarizeRouteAtIndex(route, selection.index, forecast.valid_times[selection.index])
    }));

    const onset = forecast.forecast_hours.map((hour, index) => ({
        hour: finiteNumber(hour),
        index,
        ...summarizeRouteAtIndex(route, index, forecast.valid_times[index])
    })).find(period => period.hazard.severity >= HRRR_HAZARD_LEVELS.caution.severity) || null;

    return {
        routeId,
        routeName: route.name || routeId,
        periods,
        onset
    };
}

// Kilometres between two [lat, lon] places, by flat-map arithmetic: good to a few metres over
// the length of a road stretch.
function kmBetween(a, b) {
    const north = (b[0] - a[0]) * 111.2;
    const east = (b[1] - a[1]) * 111.2 * Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180);
    return Math.hypot(north, east);
}

// Where a line passes nearest to a place. `at` counts along the line: 2.5 is halfway from its
// third point to its fourth.
function placeOnLine(place, line) {
    const eastScale = Math.cos(place[0] * Math.PI / 180);
    let best = { at: 0, coord: line[0], km: Infinity };
    for (let i = 0; i < line.length - 1; i++) {
        const a = line[i];
        const b = line[i + 1];
        const east = (b[1] - a[1]) * eastScale;
        const north = b[0] - a[0];
        const lengthSquared = east * east + north * north;
        const along = lengthSquared === 0 ? 0
            : (((place[1] - a[1]) * eastScale) * east + (place[0] - a[0]) * north) / lengthSquared;
        const t = Math.max(0, Math.min(1, along));
        const coord = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        const km = kmBetween(place, coord);
        if (km < best.km) best = { at: i + t, coord, km };
    }
    return best;
}

/**
 * Stretches of one road as a single line, each turned to begin where the one before ended.
 * The line begins with the stretch that passes nearest one of `places` and takes the nearer
 * stretch first where two meet the same end, so a fork far from them cannot lead it away:
 * the road report files I-80 either side of Silver Creek Junction under US-40 as well, since
 * UDOT's names for those two stretches mention it.
 * A stretch that meets neither end is left out.
 */
export function joinRoadLines(lines, places = [], limitKm = ROAD_JOIN_LIMIT_KM) {
    const rest = lines.filter(line => Array.isArray(line) && line.length > 1).map(line => [...line]);
    if (places.length > 0) {
        const km = new Map(rest.map(line => [line, Math.min(...places.map(place => placeOnLine(place, line).km))]));
        rest.sort((a, b) => km.get(a) - km.get(b));
    }
    const joined = rest.shift() ?? [];
    for (let i = 0; i < rest.length;) {
        const line = rest[i];
        const head = joined[0];
        const tail = joined[joined.length - 1];
        if (kmBetween(tail, line[0]) <= limitKm) joined.push(...line);
        else if (kmBetween(tail, line[line.length - 1]) <= limitKm) joined.push(...line.reverse());
        else if (kmBetween(head, line[line.length - 1]) <= limitKm) joined.unshift(...line);
        else if (kmBetween(head, line[0]) <= limitKm) joined.unshift(...line.reverse());
        else { i += 1; continue; }
        rest.splice(i, 1);
        i = 0;
    }
    return joined;
}

/**
 * A corridor's forecast along its real road, for one hour. `stretches` are the road's lines as
 * the map draws them, each [lat, lon] by [lat, lon]. Each point is put where the road passes
 * nearest to it, and the road between two neighbours takes the worse of the two. The road
 * before the first point and after the last has no forecast and is left out.
 */
export function forecastAlongRoad(routeId, points, stretches = []) {
    const line = joinRoadLines(stretches, points.map(point => [point.lat, point.lon]));
    if (line.length < 2) return [];
    const placed = points
        .map(point => ({ point, ...placeOnLine([point.lat, point.lon], line) }))
        .sort((a, b) => a.at - b.at);

    return placed.slice(0, -1)
        .map((start, index) => ({ start, end: placed[index + 1], index }))
        // Two points that land on one spot of the road have no road between them.
        .filter(({ start, end }) => end.at > start.at)
        .map(({ start, end, index }) => {
            const worstPoint = start.point.hazard.severity >= end.point.hazard.severity ? start.point : end.point;
            return {
                id: `${routeId}-${index}`,
                start: start.point,
                end: end.point,
                line: [start.coord, ...line.slice(Math.floor(start.at) + 1, Math.ceil(end.at)), end.coord],
                hazard: worstPoint.hazard,
                forecast: worstPoint.forecast,
                worstPointName: worstPoint.name
            };
        });
}

/**
 * Build map-ready forecast points for one hour and, for a corridor whose real road is given
 * (`roadStretches`: its lines, by route id), the pieces of that road between its points. A
 * straight line from one point to the next crosses country with no road in it, so none is made.
 */
export function buildForecastMapData(forecast, index, roadStretches = {}) {
    const hour = finiteNumber(forecast?.forecast_hours?.[index]);
    const validTime = forecast?.valid_times?.[index] || null;

    const routes = Object.entries(forecast?.routes || {}).map(([routeId, route]) => {
        const points = (route.waypoints || []).map(waypoint => {
            const lat = finiteNumber(waypoint.lat);
            const lon = finiteNumber(waypoint.lon);
            if (lat === null || lon === null) return null;

            const pointForecast = getWaypointForecastAtIndex(waypoint, index, validTime);
            return {
                name: waypoint.name || 'Forecast point',
                lat,
                lon,
                elevation_m: finiteNumber(waypoint.elevation_m),
                forecast: pointForecast,
                hazard: classifyRoadHazard(pointForecast)
            };
        }).filter(Boolean);

        return {
            routeId,
            routeName: route.name || routeId,
            points,
            segments: forecastAlongRoad(routeId, points, roadStretches[routeId])
        };
    });

    return { index, hour, validTime, routes };
}

export function getForecastFreshness(initTime, now = Date.now()) {
    const initMs = new Date(initTime).getTime();
    if (!Number.isFinite(initMs)) {
        return { level: 'unavailable', ageHours: null, label: 'Initialization time unavailable' };
    }

    const ageHours = Math.max(0, (Number(now) - initMs) / 3600000);
    if (ageHours <= 3) return { level: 'fresh', ageHours, label: 'Current model run' };
    if (ageHours <= 6) return { level: 'aging', ageHours, label: 'Older model run' };
    return { level: 'stale', ageHours, label: 'Stale model run' };
}
