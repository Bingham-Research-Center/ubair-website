/**
 * The ground a homepage status light speaks for, as shapes the homepage map can draw.
 *
 * Only two lights have real geography: Roads now (the stretch of road UDOT reported on) and
 * Weather now (the National Weather Service's own polygon, or the forecast zones and counties
 * an alert names). The ozone outlook is for the whole Basin and the forecast tile reads points
 * along the highways, so neither has a shape: shading an area for them would be inventing one.
 *
 * Pure functions. The rules that decide a light's colour are in statusLights.js; this file
 * only says where.
 */

import { BASIN_ZONES } from './nwsAlerts.js';

const EARTH_RADIUS_M = 6371000;
const toRad = (deg) => (deg * Math.PI) / 180;

/** Great-circle distance between two [lat, lng] points, in metres. */
export function metresBetween(a, b) {
    const dLat = toRad(b[0] - a[0]);
    const dLng = toRad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

const isPoint = (point) => Array.isArray(point) && point.length >= 2
    && Number.isFinite(point[0]) && Math.abs(point[0]) <= 90
    && Number.isFinite(point[1]) && Math.abs(point[1]) <= 180;

const round5 = (value) => Math.round(value * 1e5) / 1e5;

/** Google's encoded polyline (precision 5), as public/reference/road-lines.json stores a line. */
export function decodePolyline(encoded) {
    const points = [];
    let index = 0;
    let lat = 0;
    let lng = 0;
    const next = () => {
        let shift = 0;
        let result = 0;
        let byte;
        do {
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20 && index < encoded.length);
        return (result & 1) ? ~(result >> 1) : (result >> 1);
    };
    while (index < encoded.length) {
        lat += next();
        lng += next();
        points.push([lat / 1e5, lng / 1e5]);
    }
    return points;
}

// A point's distance from the line through two others, in metres, on a flat patch of ground
// (good to well under a metre over the few kilometres between two kept points).
function offLine(point, from, to) {
    const scale = Math.cos(toRad(from[0]));
    const x = (point[1] - from[1]) * scale;
    const y = point[0] - from[0];
    const dx = (to[1] - from[1]) * scale;
    const dy = to[0] - from[0];
    const length2 = dx * dx + dy * dy;
    const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, (x * dx + y * dy) / length2));
    return Math.hypot(x - t * dx, y - t * dy) * toRad(1) * EARTH_RADIUS_M;
}

/**
 * The same line with fewer points (Douglas–Peucker): no dropped point lay further than
 * `toleranceM` from the line that is kept. The ends always stay.
 */
export function thinPath(path, toleranceM) {
    if (path.length <= 2) return [...path];
    const keep = new Array(path.length).fill(false);
    keep[0] = true;
    keep[path.length - 1] = true;
    const spans = [[0, path.length - 1]];
    while (spans.length) {
        const [first, last] = spans.pop();
        let worst = -1;
        let worstDistance = toleranceM;
        for (let i = first + 1; i < last; i += 1) {
            const distance = offLine(path[i], path[first], path[last]);
            if (distance > worstDistance) {
                worst = i;
                worstDistance = distance;
            }
        }
        if (worst !== -1) {
            keep[worst] = true;
            spans.push([first, worst], [worst, last]);
        }
    }
    return path.filter((_, i) => keep[i]);
}

// The roads page draws the surveyed centreline only while UDOT's stretch still starts and ends
// within this distance of where the centreline was cut (ROAD_LINE_END_LIMIT_M in
// public/js/roads/RoadWeatherMap.js; hazardShapes.test.js holds the two numbers together).
export const ROAD_LINE_END_LIMIT_M = 300;
// The homepage map is small and cannot be zoomed: a pixel there is over 100 m of ground, so
// a line thinned to this draws the same and is a fraction of the size.
export const HOME_LINE_TOLERANCE_M = 40;

/**
 * The line to draw for one stretch of road: the surveyed centreline when the stretch is still
 * the one it was cut for, otherwise UDOT's own points. Null if there is no line at all.
 *
 * @param segment  { name, coordinates } as UDOT reports the stretch
 * @param lines    the `lines` object of public/reference/road-lines.json, or null
 */
export function roadPath(segment, lines) {
    const own = (Array.isArray(segment?.coordinates) ? segment.coordinates : []).filter(isPoint);
    if (own.length < 2) return null;
    let path = own;
    const stored = lines?.[segment.name];
    if (stored && isPoint(stored.from) && isPoint(stored.to) && typeof stored.line === 'string'
        && metresBetween(own[0], stored.from) <= ROAD_LINE_END_LIMIT_M
        && metresBetween(own.at(-1), stored.to) <= ROAD_LINE_END_LIMIT_M) {
        const surveyed = decodePolyline(stored.line).filter(isPoint);
        if (surveyed.length > 1) path = surveyed;
    }
    return thinPath(path, HOME_LINE_TOLERANCE_M).map(([lat, lng]) => [round5(lat), round5(lng)]);
}

/**
 * One line per stretch of road that is not dry, coloured as the light colours it.
 *
 * @param reports  the roads light's own classified reports: { name, where, condition, coordinates }
 */
export function roadAreas(reports, lines) {
    return reports
        .filter((report) => report.condition === 'red' || report.condition === 'yellow')
        .map((report) => ({ report, path: roadPath(report, lines) }))
        .filter(({ path }) => path)
        .map(({ report, path }) => ({
            kind: 'line',
            level: report.condition === 'red' ? 'red' : 'amber',
            name: report.where,
            path,
        }));
}

/**
 * Where the floor's alerts apply. An alert with its own polygon (a flash flood or severe
 * thunderstorm warning) is drawn as that polygon; any other is drawn as the floor zones and
 * counties it names, each once, in its worst colour.
 *
 * @param alerts  floor alerts, warnings first, as the weather light lists them
 */
export function alertAreas(alerts) {
    const areas = [];
    const zones = new Map(); // code → area; the first to name a zone is the worst (warnings lead)
    for (const alert of alerts) {
        const level = alert.level === 'warning' ? 'red' : 'amber';
        if (Array.isArray(alert.polygon) && alert.polygon.length) {
            areas.push({ kind: 'polygon', level, name: alert.event, rings: alert.polygon });
            continue;
        }
        for (const code of alert.zones || []) {
            if (!Object.hasOwn(BASIN_ZONES.floor, code) || zones.has(code)) continue;
            const area = { kind: 'zone', level, name: alert.event, code };
            zones.set(code, area);
            areas.push(area);
        }
    }
    return areas;
}
