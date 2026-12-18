import fs from 'fs';
import path from 'path';
import NodeCache from 'node-cache';
import { fetchJson } from './outboundFetch.js';
import { FLOOR_BOX } from './statusLights.js';
import SnowDetectionService from './snowDetectionService.js';
import { fetchNWSGridpointForecast } from './nwsHelpers.js';
import { CLOSED_STATUS, classifyUdotRoad, isMajorBasinRoute } from './roadConditionRules.js';
import { AHEAD_TOLERANCE_MS, roadStationIsCurrent } from './statusLights.js';
import { routeOf } from './roadConditionRules.js';

const cache = new NodeCache({ stdTTL: 300 });

// How long an answer from UDOT is served. Each is a minute longer than the longest wait between
// two runs of the job that asks for it (REFRESH_CRON in backgroundRefresh.js: five minutes,
// five, and fifteen with up to a minute of jitter), so while the jobs run a page request
// always finds a copy and never reaches UDOT. trafficEventsService.js does the same (#455).
export const HELD_SECONDS = Object.freeze({ essential: 360, frequent: 360, infrequent: 1020 });
// With no copy held a page request asks UDOT itself, but not this soon after the last attempt.
export const RETRY_SECONDS = 60;
// How long one built answer to /api/road-weather is served (#540). The build is most of what a
// view of the roads page costs the box: this makes it four a minute at most, however many
// views there are, and a station that leaves the feed leaves the page at most this much later.
export const ROAD_DATA_HELD_SECONDS = 15;
// How long Open-Meteo's answer about a place is served, a failure included (#540). With the
// places below it fixes the number of calls: no place is asked more than 36 times a day,
// however many ask about it and whether or not Open-Meteo answers. Forty minutes is John's call
// (18 Dec 2026): 180 places make 6,480 calls a day at most, against an allowance of under
// 10,000, with room for about 97 more places. Nothing runs on a clock: the hold starts when a
// reader asks about a place, so it has no offset against the hour.
export const OPEN_METEO_HELD_SECONDS = 2400;
// What Open-Meteo is asked for. Ten variables or fewer: it counts a request for more as more
// than one call (15 variables as 1.5). No page reads an hourly series, so none is asked for.
export const OPEN_METEO_CURRENT = Object.freeze([
    'temperature_2m', 'relative_humidity_2m', 'precipitation', 'snowfall', 'visibility',
    'wind_speed_10m', 'wind_direction_10m'
]);
// The summary cards' place while no station on the Basin floor reports (ConditionCards.js).
export const BASIN_SUMMARY_POINT = Object.freeze([40.3033, -109.7]);
// A number as an address may give it: digits and a decimal point, nothing else.
const DECIMAL = /^-?\d{1,3}(\.\d{1,15})?$/;
// A place as it is held and as Open-Meteo is asked about it: to about 100 m.
const placeKey = (lat, lon) => `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
/** A stretch's own point, the middle of UDOT's line: its forecast and its readings are read here. */
export const middleOf = (coordinates) => (
    Array.isArray(coordinates) && coordinates.length > 0 ? coordinates[Math.floor(coordinates.length / 2)] : null);
const pending = new Map();
const lastAttempt = new Map();
// A station's time, kept while it is one that arrived ahead of the clock (`rememberFutureStamps`).
const futureStamps = new Map();

// Decode Google polyline encoding
function decodePolyline(encoded) {
    const points = [];
    let lat = 0, lng = 0;
    let index = 0;

    while (index < encoded.length) {
        let shift = 0, result = 0;
        let byte;
        do {
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);
        lat += (result & 1) ? ~(result >> 1) : (result >> 1);

        shift = 0;
        result = 0;
        do {
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);
        lng += (result & 1) ? ~(result >> 1) : (result >> 1);

        points.push([lat / 1e5, lng / 1e5]);
    }
    return points;
}

/**
 * Is this point on the Basin floor, by the box the homepage lights use? The UDOT feeds are
 * fetched for a much wider area (passes, the Wasatch Back, the north slope), which the map
 * shows; the page's Basin summary must speak for the Basin only. UDOT gives a position and no
 * elevation, so the box is the whole test, as it is for the homepage's road-station gusts.
 */
export function onBasinFloor(lat, lng) {
    return Number.isFinite(lat) && Number.isFinite(lng) &&
        lat >= FLOOR_BOX.south && lat <= FLOOR_BOX.north && lng >= FLOOR_BOX.west && lng <= FLOOR_BOX.east;
}

/**
 * The forecast hour in progress: the first whose valid time is not yet past. An hour's
 * precipitation is the amount up to its valid time, so this is the hour that covers `now`.
 * None is returned when the run holds no such hour, or the next one is more than an hour off.
 */
export function forecastHourNow(hours, now = Date.now()) {
    if (!Array.isArray(hours)) return null;
    const ahead = hours
        .map(hour => ({ hour, wait: Date.parse(hour?.valid_time) - now }))
        .filter(({ wait }) => wait >= 0 && wait <= 60 * 60 * 1000)
        .sort((a, b) => a.wait - b.wait);
    return ahead[0]?.hour ?? null;
}

class RoadWeatherService {
    constructor(cameraAnalysisScheduler = null) {
        this.udotApiKey = process.env.UDOT_API_KEY || '';
        this.nwsUserAgent = 'BasinWX/1.0 (basinwx.com)';
        this.snowDetectionService = new SnowDetectionService();
        this.cameraAnalysisScheduler = cameraAnalysisScheduler;
        this.lastRoadConditionsUpdate = null;
        this.heldRoadData = null;
        this.roadDataBuild = null;
        this.uintahBasinBounds = {
            north: 41.0,    // Expanded north to include more mountain areas
            south: 39.5,    // Expanded south for broader coverage
            east: -108.5,   // Expanded east
            west: -111.5    // Expanded west to include Daniels Summit area and mountain passes
        };
    }

    /**
     * One UDOT feed. The timed job passes `refresh: true` and is the request to UDOT. A page
     * request reads the copy held from the job's last answer. With none held (just after a
     * start, after a missed run, or on a preview, which runs no jobs) a page request asks too,
     * but it joins a request already on its way, and it does not ask again within a minute of
     * the last attempt: a UDOT that is down is not asked once for every page view.
     */
    udotFeed(key, heldSeconds, refresh, load) {
        const held = cache.get(key);
        if (held && !refresh) return Promise.resolve(held);
        if (pending.has(key)) return pending.get(key);
        if (!refresh && Date.now() - (lastAttempt.get(key) ?? -Infinity) < RETRY_SECONDS * 1000) {
            return Promise.reject(new Error(`${key}: no copy is held, and UDOT was asked under a minute ago`));
        }
        lastAttempt.set(key, Date.now());
        const request = load()
            .then(records => {
                cache.set(key, records, heldSeconds);
                return records;
            })
            .finally(() => pending.delete(key));
        pending.set(key, request);
        return request;
    }

    /**
     * `refresh: true` asks UDOT even when a copy is held: the background job's call. A read of
     * the held copy is a normal read of a healthy feed. `cached` is for records served from a
     * store after the feed has failed (#419); nothing here does.
     */
    fetchUDOTRoadConditions({ refresh = false } = {}) {
        return this.udotFeed('udot_road_conditions', HELD_SECONDS.essential, refresh, () => this.loadUDOTRoadConditions());
    }

    async loadUDOTRoadConditions() {
        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/roadconditions?key=${this.udotApiKey}&format=json`;
            const data = await fetchJson(url, {
                headers: {
                    'Accept': 'application/json'
                }
            });

            // Filter for Uintah Basin roads using geographic coordinates
            const basinRoads = data.filter(road => {
                if (!road.EncodedPolyline) return false;

                try {
                    const coordinates = decodePolyline(road.EncodedPolyline);

                    // Check if any part of the road passes through Uintah Basin bounds
                    const hasBasinSegment = coordinates.some(coord => {
                        const lat = coord[0];
                        const lng = coord[1];
                        return lat >= this.uintahBasinBounds.south &&
                               lat <= this.uintahBasinBounds.north &&
                               lng >= this.uintahBasinBounds.west &&
                               lng <= this.uintahBasinBounds.east;
                    });

                    return hasBasinSegment;
                } catch (error) {
                    console.warn(`Failed to decode polyline for ${road.RoadwayName}:`, error);
                    // Fallback to name-based filtering for roads we can't decode
                    const roadName = road.RoadwayName.toLowerCase();
                    return roadName.includes('vernal') || roadName.includes('roosevelt') ||
                           roadName.includes('duchesne') || roadName.includes('uintah');
                }
            });

            const processedRoads = basinRoads.map(road => {
                let coordinates = [];
                try {
                    coordinates = decodePolyline(road.EncodedPolyline);
                } catch (error) {
                    console.warn(`Failed to decode polyline for ${road.RoadwayName}:`, error);
                }

                // US-40, US-191 or SR-87 inside the Basin: snow covering one of these is red.
                const major = isMajorBasinRoute({ name: road.RoadwayName, coordinates });

                return {
                    id: road.Id,
                    sourceId: road.SourceId,
                    name: road.RoadwayName,
                    roadCondition: road.RoadCondition,
                    weatherCondition: road.WeatherCondition,
                    restriction: road.Restriction,
                    encodedPolyline: road.EncodedPolyline,
                    coordinates: coordinates,
                    source: 'UDOT',
                    cached: false,
                    major,
                    lastUpdated: this.udotTimestamp(road.LastUpdated),
                    condition: this.mapUDOTConditionToColor(road.RoadCondition, road.WeatherCondition, road.Restriction, { major })
                };
            });

            return processedRoads;
        } catch (error) {
            console.error('Error fetching UDOT road conditions:', error);
            throw error;
        }
    }

    udotTimestamp(value) {
        const timestamp = Number(value) * 1000;
        return Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp).toISOString() : null;
    }

    latestUpdate(records) {
        const times = records.map(record => Date.parse(record.lastUpdated)).filter(Number.isFinite);
        return times.length ? new Date(Math.max(...times)).toISOString() : null;
    }

    // The rules live in roadConditionRules.js, shared with the homepage roads light, so the
    // roads page and the homepage give the same stretch of road the same colour.
    mapUDOTConditionToColor(roadCondition, weatherCondition, restriction, options) {
        const { condition, status, reason } = classifyUdotRoad(roadCondition, weatherCondition, restriction, options);
        return { condition, status, reason };
    }

    async fetchNWSData(lat, lon) {
        const cacheKey = `nws_${lat}_${lon}`;
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const { current, upcoming } = await fetchNWSGridpointForecast(lat, lon);
            const processedForecast = { current, upcoming, warnings: [] };
            cache.set(cacheKey, processedForecast);
            return processedForecast;
        } catch (error) {
            console.error('Error fetching NWS data:', error);
            return null;
        }
    }

    /**
     * The places the roads page asks Open-Meteo about: the middle of each stretch, each camera
     * and the summary cards' point, from the road answer last built (one is built if there is
     * none yet). Readings are given for these and for nowhere else.
     */
    async readingPlaces() {
        const data = this.heldRoadData?.data ?? await this.getHeldRoadData().catch(() => null);
        if (this.placesRead?.from !== data) {
            const places = new Set([placeKey(...BASIN_SUMMARY_POINT)]);
            for (const segment of data?.segments ?? []) {
                const middle = middleOf(segment.coordinates);
                if (middle) places.add(placeKey(...middle));
            }
            for (const camera of data?.cameras ?? []) {
                if (Number.isFinite(camera.lat) && Number.isFinite(camera.lng)) places.add(placeKey(camera.lat, camera.lng));
            }
            this.placesRead = { from: data, places };
        }
        return this.placesRead.places;
    }

    /**
     * The place an address names, or why it names none: 400 for anything but two plain
     * numbers, 404 for numbers that are not one of the page's places. A page view must never
     * set the pace of an outside service, so the address is only looked up here. What goes to
     * Open-Meteo is the place this box holds, never the address's own text.
     */
    async readingPlace(latText, lonText) {
        if (!DECIMAL.test(latText) || !DECIMAL.test(lonText)) return { refused: 400 };
        const key = placeKey(latText, lonText);
        if (!(await this.readingPlaces()).has(key)) return { refused: 404 };
        const [lat, lon] = key.split(',');
        return { lat, lon };
    }

    /**
     * Open-Meteo's readings at one place, null when they cannot be had. The answer is served
     * for OPEN_METEO_HELD_SECONDS, and so is a failure: a place Open-Meteo refused is not asked
     * again any sooner. A request joins one already on its way to the same place.
     */
    async fetchOpenMeteoData(lat, lon) {
        const [latitude, longitude] = placeKey(lat, lon).split(',');
        const cacheKey = `openmeteo_${latitude}_${longitude}`;
        const held = cache.get(cacheKey);
        if (held !== undefined) return held;
        if (pending.has(cacheKey)) return pending.get(cacheKey);

        const request = this.loadOpenMeteoData(latitude, longitude)
            .catch(error => {
                console.error('Error fetching Open-Meteo data:', error);
                return null;
            })
            .then(data => {
                cache.set(cacheKey, data, OPEN_METEO_HELD_SECONDS);
                return data;
            })
            .finally(() => pending.delete(cacheKey));
        pending.set(cacheKey, request);
        return request;
    }

    async loadOpenMeteoData(latitude, longitude) {
        const url = `https://api.open-meteo.com/v1/forecast?` +
            `latitude=${latitude}&longitude=${longitude}` +
            `&current=${OPEN_METEO_CURRENT.join(',')}` +
            `&timezone=America/Denver`;

        const data = await fetchJson(url);

        return {
            current: {
                temperature: data.current.temperature_2m,
                humidity: data.current.relative_humidity_2m,
                precipitation: data.current.precipitation,
                snowfall: data.current.snowfall,
                visibility: data.current.visibility,
                windSpeed: data.current.wind_speed_10m,
                windDirection: data.current.wind_direction_10m
            }
        };
    }

    determineRoadCondition(station, weatherData) {
        let condition = 'gray';
        let status = 'No Data';
        let reason = 'Road surface not reported';

        if (!station) {
            return { condition: 'gray', status: 'No Data', reason: 'Station data unavailable' };
        }

        const surfaceStatus = (station.surfaceStatus || '').toLowerCase();
        const surfaceTemp = parseFloat(station.roadTemp) || parseFloat(station.airTemp);
        const visibility = parseFloat(station.visibility);
        const precipitation = station.precipitation || '';
        const windSpeed = parseFloat(station.windSpeed);

        if (surfaceStatus.includes('ice') || surfaceStatus.includes('icy')) {
            condition = 'red';
            status = 'Dangerous';
            reason = 'Icy conditions';
        } else if (surfaceStatus.includes('closed')) {
            condition = 'red';
            status = 'Closed';
            reason = 'Road closed';
        } else if (surfaceStatus.includes('snow') || precipitation.toLowerCase().includes('snow')) {
            if (surfaceTemp && surfaceTemp <= 32) {
                condition = 'yellow';
                status = 'Caution';
                reason = 'Snow on road';
            } else {
                condition = 'yellow';
                status = 'Caution';
                reason = 'Wet snow conditions';
            }
        } else if (visibility && visibility < 0.25) {
            condition = 'red';
            status = 'Dangerous';
            reason = 'Very low visibility';
        } else if (visibility && visibility < 1) {
            condition = 'yellow';
            status = 'Caution';
            reason = 'Reduced visibility';
        } else if (windSpeed && windSpeed > 40) {
            condition = 'yellow';
            status = 'Caution';
            reason = 'High wind advisory';
        } else if (surfaceStatus.includes('wet') || precipitation.toLowerCase().includes('rain')) {
            condition = 'green';
            status = 'Passable';
            reason = 'Wet roads';
        } else if (surfaceStatus.includes('dry')) {
            condition = 'green';
            status = 'Passable';
            reason = 'Normal conditions';
        }

        return { condition, status, reason };
    }

    /**
     * The newest road forecast, or null when there is none or its run began over three hours
     * ago. The file is read again whenever it has changed on disk, so a new run is used by the
     * next request, and the age is checked on every call. A parsed run used to be kept for an
     * hour, whatever had arrived and however old it had grown (#484).
     */
    loadHRRRForecast() {
        try {
            const filePath = path.join(process.cwd(), 'public', 'api', 'static', 'road-forecast', 'latest.json');
            if (!fs.existsSync(filePath)) {
                return null;
            }

            // An upload replaces the file in one step (replaceWithCopy in routes/dataUpload.js),
            // so a changed time or size is a whole new file.
            const { mtimeMs, size } = fs.statSync(filePath);
            if (this.hrrrFile?.mtimeMs !== mtimeMs || this.hrrrFile?.size !== size) {
                // Let go of the run held before the read: if this file cannot be read, the next
                // one is read even when it has the old run's size and time.
                this.hrrrFile = null;
                this.hrrrFile = { mtimeMs, size, forecast: JSON.parse(fs.readFileSync(filePath, 'utf8')) };
            }
            const { forecast } = this.hrrrFile;

            // A run that began over 3 hours ago is not used, nor is a file that does not say
            // when its run began: its age cannot be known.
            const initAge = Date.now() - Date.parse(forecast?.init_time);
            if (!Number.isFinite(initAge)) {
                console.log('HRRR forecast has no readable init_time, skipping');
                return null;
            }
            if (initAge > 3 * 60 * 60 * 1000) {
                console.log('HRRR forecast too old, skipping');
                return null;
            }

            return forecast;
        } catch (error) {
            console.warn('Could not load HRRR forecast:', error.message);
            return null;
        }
    }

    getHRRRConditionAtPoint(lat, lon, hrrrForecast, now = Date.now()) {
        if (!hrrrForecast || !hrrrForecast.points || hrrrForecast.points.length === 0) {
            return null;
        }

        // Find nearest point by Euclidean distance
        let nearest = null;
        let minDist = Infinity;
        for (const pt of hrrrForecast.points) {
            const dlat = pt.lat - lat;
            const dlon = pt.lon - lon;
            const dist = dlat * dlat + dlon * dlon;
            if (dist < minDist) {
                minDist = dist;
                nearest = pt;
            }
        }

        if (!nearest) return null;

        // The hour in progress, not the file's first: that one is valid an hour after the run
        // began and a run arrives about 80 minutes after it began, so it was always in the past
        // (#484). A run with no hour for now gives this point no forecast.
        const fc = Array.isArray(nearest.forecasts) ? forecastHourNow(nearest.forecasts, now) : nearest;
        if (!fc) return null;

        return {
            temperature: fc.temp_2m,
            precipitation: fc.precip_1hr ?? null,
            snowfall: fc.precip_type === 'snow' ? (fc.precip_1hr ?? null) : (fc.precip_type ? 0 : null),
            windSpeed: fc.wind_speed_10m ?? null,
            visibility: Number.isFinite(fc.visibility) ? fc.visibility * 1000 : null // km to meters
        };
    }

    // --- Ensemble helpers ---

    cameraSnowLevelToCondition(snowLevel) {
        switch (snowLevel) {
            case 'heavy':
                return { condition: 'red', status: 'Heavy Snow', reason: 'Heavy snow on camera' };
            case 'moderate':
                return { condition: 'yellow', status: 'Moderate Snow', reason: 'Moderate snow on camera' };
            case 'light':
                return { condition: 'yellow', status: 'Light Snow', reason: 'Light snow on camera' };
            case 'none':
                return { condition: 'green', status: 'Clear', reason: 'No snow detected' };
            case 'unknown':
            default:
                return { condition: 'gray', status: 'No Data', reason: 'Camera condition unavailable' };
        }
    }

    gatherSourcesForSegment(segment, hrrrForecast, cameraDetections, stations) {
        const DEFAULT_WEIGHTS = { udot: 0.50, hrrr: 0.25, camera: 0.15, station: 0.10 };
        const sources = [];

        // 1. UDOT road condition (already computed)
        if (segment.overallCondition && segment.overallCondition.condition !== 'gray') {
            sources.push({
                name: 'udot',
                condition: segment.overallCondition.condition,
                status: segment.overallCondition.status,
                reason: segment.overallCondition.reason,
                weight: DEFAULT_WEIGHTS.udot
            });
        }

        // 2. HRRR forecast at segment midpoint
        const midpoint = middleOf(segment.coordinates);
        if (hrrrForecast && midpoint) {
            const hrrrWeather = this.getHRRRConditionAtPoint(midpoint[0], midpoint[1], hrrrForecast);
            if (hrrrWeather) {
                const hrrrRoadCondition = this.estimateRoadCondition({ route: segment.route || segment.name || '', name: segment.name || '' }, hrrrWeather);
                if (hrrrRoadCondition.condition !== 'gray') {
                    sources.push({
                        name: 'hrrr',
                        condition: hrrrRoadCondition.condition,
                        status: hrrrRoadCondition.status,
                        reason: hrrrRoadCondition.reason,
                        weight: DEFAULT_WEIGHTS.hrrr
                    });
                }
            }
        }

        // 3. Camera snow detection — find cameras within 15 miles of segment
        if (cameraDetections && cameraDetections.length > 0 && segment.coordinates && segment.coordinates.length > 0) {
            const nearbyCameraConditions = [];
            for (const det of cameraDetections) {
                if (!det.cameraLocation) continue;
                const dist = this.getDistanceToSegment(
                    { lat: det.cameraLocation.lat, lng: det.cameraLocation.lng },
                    segment.coordinates
                );
                if (dist < 15) {
                    const condition = this.cameraSnowLevelToCondition(det.snowLevel);
                    if (condition.condition !== 'gray') nearbyCameraConditions.push(condition);
                }
            }
            if (nearbyCameraConditions.length > 0) {
                const worst = this.getWorstCondition(nearbyCameraConditions);
                if (worst.condition !== 'gray') {
                    sources.push({
                        name: 'camera',
                        condition: worst.condition,
                        status: worst.status,
                        reason: worst.reason,
                        weight: DEFAULT_WEIGHTS.camera
                    });
                }
            }
        }

        // 4. Weather stations — find stations within 20 miles of segment
        if (stations && stations.length > 0 && segment.coordinates && segment.coordinates.length > 0) {
            const nearbyStationConditions = [];
            for (const st of stations) {
                const dist = this.getDistanceToSegment(st, segment.coordinates);
                if (dist < 20 && st.condition && st.condition.condition !== 'gray') {
                    nearbyStationConditions.push(st.condition);
                }
            }
            if (nearbyStationConditions.length > 0) {
                const worst = this.getWorstCondition(nearbyStationConditions);
                if (worst.condition !== 'gray') {
                    sources.push({
                        name: 'station',
                        condition: worst.condition,
                        status: worst.status,
                        reason: worst.reason,
                        weight: DEFAULT_WEIGHTS.station
                    });
                }
            }
        }

        return sources;
    }

    computeEnsembleCondition(sources) {
        const SEVERITY = { green: 0, yellow: 1, red: 2 };

        // Filter out gray/unknown
        const valid = sources.filter(s => SEVERITY[s.condition] !== undefined);

        if (valid.length === 0) {
            return { condition: 'gray', status: 'No Data', reason: 'No data sources available', sources: [], ensembleScore: null };
        }

        // Redistribute weights proportionally among available sources
        const totalWeight = valid.reduce((sum, s) => sum + s.weight, 0);
        const normalized = valid.map(s => ({ ...s, weight: s.weight / totalWeight }));

        // Compute weighted average score
        const ensembleScore = normalized.reduce((sum, s) => sum + s.weight * SEVERITY[s.condition], 0);

        // UDOT's own report of a closure, ice, or snow covering a major route stands. It is what
        // someone saw on the road; a forecast and a camera estimate must not average it down
        // to "use caution".
        const udotRed = normalized.find(s => s.name === 'udot' && s.condition === 'red');

        // Threshold to final condition
        let condition, status;
        if (udotRed) {
            condition = 'red';
            // A closure is said outright: "Dangerous" reads as a road one may still drive.
            status = udotRed.status === CLOSED_STATUS ? CLOSED_STATUS : 'Dangerous';
        } else if (ensembleScore < 0.5) {
            condition = 'green';
            status = 'Clear';
        } else if (ensembleScore < 1.5) {
            condition = 'yellow';
            status = 'Use Caution';
        } else {
            condition = 'red';
            status = 'Dangerous';
        }

        // Build summary reason
        const reasonParts = normalized.map(s => `${s.name} ${s.status.toLowerCase()}`);
        const reason = `Ensemble: ${reasonParts.join(', ')}`;

        return {
            condition,
            status,
            reason,
            sources: normalized.map(s => ({ name: s.name, condition: s.condition, weight: parseFloat(s.weight.toFixed(2)) })),
            ensembleScore: parseFloat(ensembleScore.toFixed(2))
        };
    }

    async getCompleteRoadData() {
        try {
            // 1. Load HRRR forecast (sync, from disk cache)
            const hrrrForecast = this.loadHRRRForecast();
            if (hrrrForecast) {
                console.log('HRRR forecast loaded for ensemble');
            }

            // 2. Fetch all live data sources in parallel
            const results = await Promise.allSettled([
                this.fetchUDOTRoadConditions(),
                this.fetchUDOTCameras(),
                this.fetchUDOTWeatherStations()
            ]);
            const [udotRoads, cameras, weatherStations] = results.map(result =>
                result.status === 'fulfilled' && Array.isArray(result.value) ? result.value : []
            );
            const sources = Object.fromEntries(['roads', 'cameras', 'stations'].map((name, index) => {
                const records = [udotRoads, cameras, weatherStations][index];
                const available = results[index].status === 'fulfilled' && records.length > 0;
                return [name, {
                    status: available ? (records.some(record => record.cached) ? 'cached' : 'available') : 'unavailable',
                    lastUpdated: this.latestUpdate(records),
                    message: available ? null : `UDOT ${name} feed unavailable or returned no data`
                }];
            }));
            if (udotRoads.length > 0) this.lastRoadConditionsUpdate = sources.roads.lastUpdated;
            sources.roads.lastUpdated = this.lastRoadConditionsUpdate;

            // Get camera snow detections from scheduler cache (no API calls triggered)
            // If scheduler is not available, fall back to direct analysis (backwards compatibility)
            let cameraSnowDetections;
            if (this.cameraAnalysisScheduler) {
                cameraSnowDetections = this.cameraAnalysisScheduler.getCachedResults();
            } else {
                // Fallback: direct analysis with HRRR temperature fallback
                cameraSnowDetections = await this.analyzeCamerasForSnow(cameras, weatherStations, hrrrForecast);
            }

            // 4. Build UDOT road segments with ensemble conditions
            const roadSegments = udotRoads.map(udotRoad => {
                const segment = {
                    id: `udot-${udotRoad.id}`,
                    name: udotRoad.name,
                    route: this.extractRouteNumber(udotRoad.name),
                    coordinates: udotRoad.coordinates,
                    overallCondition: udotRoad.condition,
                    type: 'monitored',
                    source: udotRoad.source,
                    cached: udotRoad.cached,
                    major: udotRoad.major === true,
                    closed: udotRoad.condition?.status === CLOSED_STATUS,
                    lastUpdated: udotRoad.lastUpdated,
                    roadCondition: udotRoad.roadCondition,
                    weatherCondition: udotRoad.weatherCondition,
                    restriction: udotRoad.restriction
                };

                // Compute ensemble from all available sources
                const sources = this.gatherSourcesForSegment(segment, hrrrForecast, cameraSnowDetections, weatherStations);
                segment.overallCondition = this.computeEnsembleCondition(sources);

                // What UDOT itself reported, apart from the blend, and the major Basin route the
                // stretch is on, if any: the corridor table's "Now" reads these two (#482).
                segment.udot = classifyUdotRoad(segment.roadCondition, segment.weatherCondition, segment.restriction, { major: segment.major });
                segment.majorRoute = segment.major ? routeOf(segment.name) : null;

                return segment;
            });

            return {
                status: sources.roads.status,
                sources,
                segments: roadSegments,
                cameras: cameras,
                // Everything is still sent, for the map. `basinFloor` marks what the Basin
                // summary may use: a camera on SR-150 at milepost 50 once made it say "Snow".
                stations: weatherStations.map(station => (
                    { ...station, basinFloor: onBasinFloor(station.lat, station.lng) })),
                // The per-view breakdown stays with the scheduler. Only the experimental toggle read
                // it, and with one view a camera it repeats the camera's own result (#485).
                cameraDetections: (Array.isArray(cameraSnowDetections) ? cameraSnowDetections : []).map(
                    ({ perViewDetections, aggregation, displayState, ...detection }) => (
                        { ...detection, basinFloor: onBasinFloor(detection.cameraLocation?.lat, detection.cameraLocation?.lng) })),
                hrrrAvailable: hrrrForecast !== null,
                totalRoads: roadSegments.length,
                totalCameras: cameras.length,
                totalStations: weatherStations.length,
                cameraAnalyzedLocations: Array.isArray(cameraSnowDetections) ? cameraSnowDetections.length : 0,
                monitoredRoads: roadSegments.length,
                lastUpdated: sources.roads.lastUpdated
            };
        } catch (error) {
            console.error('Error getting complete road data:', error);
            throw error;
        }
    }

    /**
     * What /api/road-weather sends: `getCompleteRoadData`'s answer, built at most once in
     * ROAD_DATA_HELD_SECONDS. Requests that arrive during a build wait for that build. The time
     * counts from the build's start, when its inputs were read. A build that fails is not held.
     */
    getHeldRoadData() {
        const held = this.heldRoadData;
        if (held && Date.now() - held.began < ROAD_DATA_HELD_SECONDS * 1000) return Promise.resolve(held.data);
        if (!this.roadDataBuild) {
            const began = Date.now();
            this.roadDataBuild = this.getCompleteRoadData()
                .then(data => {
                    this.heldRoadData = { data, began };
                    return data;
                })
                .finally(() => { this.roadDataBuild = null; });
        }
        return this.roadDataBuild;
    }

    async analyzeCamerasForSnow(cameras, weatherStations = [], hrrrForecast = null) {
        try {
            const detectionResults = await this.snowDetectionService.analyzeCamerasBatch(cameras, weatherStations, hrrrForecast);
            return detectionResults;
        } catch (error) {
            console.error('Error analyzing cameras for snow:', error);
            return [];
        }
    }

    extractRouteNumber(roadName) {
        // Extract route designation from road name
        const name = roadName.toLowerCase();

        if (name.includes('us-40') || name.includes('us 40') || name.includes('highway 40')) return 'US-40';
        if (name.includes('us-191') || name.includes('us 191') || name.includes('highway 191')) return 'US-191';
        if (name.includes('sr-87') || name.includes('sr 87') || name.includes('state route 87')) return 'SR-87';
        if (name.includes('sr-121') || name.includes('sr 121') || name.includes('state route 121')) return 'SR-121';
        if (name.includes('i-80') || name.includes('interstate 80')) return 'I-80';

        // Extract generic route numbers
        const usMatch = name.match(/us[- ]?(\d+)/);
        if (usMatch) return `US-${usMatch[1]}`;

        const srMatch = name.match(/sr[- ]?(\d+)/);
        if (srMatch) return `SR-${srMatch[1]}`;

        const iMatch = name.match(/i[- ]?(\d+)/);
        if (iMatch) return `I-${iMatch[1]}`;

        // Default to road name if no pattern matches
        return roadName.split(' ')[0] || 'Local';
    }

    async getCurrentWeatherCondition(lat = 40.3033, lon = -109.7) {
        // Try HRRR forecast first for per-waypoint resolution
        try {
            const hrrrForecast = this.loadHRRRForecast();
            if (hrrrForecast) {
                const hrrrCondition = this.getHRRRConditionAtPoint(lat, lon, hrrrForecast);
                if (hrrrCondition) {
                    console.log('Using HRRR forecast for weather condition');
                    return hrrrCondition;
                }
            }
        } catch (error) {
            console.warn('HRRR lookup failed, falling back to Open-Meteo:', error.message);
        }

        // Fall back to Open-Meteo
        try {
            console.log('Falling back to Open-Meteo for weather condition');
            const weather = await this.fetchOpenMeteoData(lat, lon);

            if (weather && weather.current) {
                return {
                    temperature: weather.current.temperature,
                    precipitation: weather.current.precipitation,
                    snowfall: weather.current.snowfall,
                    windSpeed: weather.current.windSpeed,
                    visibility: weather.current.visibility
                };
            }
        } catch (error) {
            console.warn('Could not fetch current weather for road estimation:', error);
        }

        return null;
    }

    estimateRoadCondition(road, weather) {
        if (!weather) {
            return { condition: 'gray', status: 'No Data', reason: 'Weather data unavailable or incomplete' };
        }
        // Missing readings must neither suppress known hazards nor compare as zero.
        const reading = key => Number.isFinite(weather[key]) ? weather[key] : NaN;
        const temp = reading('temperature');
        const precip = reading('precipitation');
        const snow = reading('snowfall');
        const wind = reading('windSpeed');
        const visibility = reading('visibility');

        // Estimate based on weather conditions and road type
        let condition = 'green';
        let status = 'Normal';
        let reason = 'Estimated from regional weather';

        // Check for dangerous conditions
        if (temp <= 0 && (precip > 0 || snow > 0)) {
            condition = 'red';
            status = 'Likely Icy';
            reason = 'Below freezing with precipitation';
        }
        // Check for caution conditions
        else if (temp <= 2 && (precip > 0 || snow > 0)) {
            condition = 'yellow';
            status = 'Possible Ice';
            reason = 'Near freezing with precipitation';
        }
        else if (snow > 0.5) {
            condition = 'yellow';
            status = 'Snow Likely';
            reason = 'Snowfall in area';
        }
        else if (precip > 2 || visibility < 1000) {
            condition = 'yellow';
            status = 'Wet/Reduced Visibility';
            reason = 'Heavy rain or low visibility';
        }
        else if (wind > 15) {
            condition = 'yellow';
            status = 'Windy';
            reason = 'High winds possible';
        }

        // Mountain/forest roads are more susceptible
        if ((road.route || '').toLowerCase().includes('forest') ||
            (road.route || '').toLowerCase().includes('mountain') ||
            (road.name || '').toLowerCase().includes('canyon')) {
            if (condition === 'green' && (temp < 5 || precip > 0)) {
                condition = 'yellow';
                status = 'Mountain Road Caution';
                reason = 'Higher elevation conditions may vary';
            }
        }

        if (condition === 'green' && ![temp, precip, snow, wind, visibility].every(Number.isFinite)) {
            return { condition: 'gray', status: 'No Data', reason: 'Weather data unavailable or incomplete' };
        }
        return { condition, status, reason };
    }

    fetchUDOTCameras({ refresh = false } = {}) {
        return this.udotFeed('udot_cameras', HELD_SECONDS.essential, refresh, () => this.loadUDOTCameras());
    }

    async loadUDOTCameras() {
        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/cameras?key=${this.udotApiKey}&format=json`;
            const data = await fetchJson(url, {
                headers: {
                    'Accept': 'application/json'
                }
            });

            // Filter cameras for Uintah Basin area
            const basinCameras = data.filter(camera => {
                const lat = parseFloat(camera.Latitude);
                const lng = parseFloat(camera.Longitude);

                return lat >= this.uintahBasinBounds.south &&
                       lat <= this.uintahBasinBounds.north &&
                       lng >= this.uintahBasinBounds.west &&
                       lng <= this.uintahBasinBounds.east;
            });

            const processedCameras = basinCameras.map(camera => ({
                id: camera.Id,
                name: camera.Location,
                roadway: camera.Roadway,
                lat: parseFloat(camera.Latitude),
                lng: parseFloat(camera.Longitude),
                source: 'UDOT',
                cached: false,
                lastUpdated: this.udotTimestamp(camera.LastUpdated),
                views: camera.Views.map(view => ({
                    url: view.Url,
                    status: view.Status,
                    description: view.Description || 'Live Camera Feed'
                }))
            }));

            return processedCameras;
        } catch (error) {
            console.error('Error fetching UDOT cameras:', error);
            throw error;
        }
    }

    async fetchUDOTWeatherStations({ refresh = false } = {}) {
        const stations = await this.udotFeed('udot_weather_stations', HELD_SECONDS.essential, refresh,
            () => this.loadUDOTWeatherStations());
        // Only stations whose reading is current are returned, judged at the time of asking, so
        // a station that falls silent drops out even while the list is held (#419).
        return stations.filter(station => roadStationIsCurrent(station, Date.now())
            && futureStamps.get(station.id) !== station.lastUpdated);
    }

    /**
     * A reading that arrives stamped ahead of the clock cannot be dated. On 7 Dec 2026 UDOT
     * sent 207 stations frozen at a time nearly five hours ahead: left out while that time was
     * ahead, each would have counted as current for 55 minutes once the clock reached it. So
     * the time is remembered, and the reading stays out until the station sends another (#543).
     */
    rememberFutureStamps(stations, now) {
        for (const station of stations) {
            if (Date.parse(station.lastUpdated) - now > AHEAD_TOLERANCE_MS) futureStamps.set(station.id, station.lastUpdated);
            else if (futureStamps.get(station.id) !== station.lastUpdated) futureStamps.delete(station.id);
        }
    }

    async loadUDOTWeatherStations() {
        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/weatherstations?key=${this.udotApiKey}&format=json`;
            const data = await fetchJson(url, {
                headers: {
                    'Accept': 'application/json'
                }
            });

            // Filter weather stations for Uintah Basin area
            const basinStations = data.filter(station => {
                const lat = parseFloat(station.Latitude);
                const lng = parseFloat(station.Longitude);

                // Only include stations with valid coordinates
                if (!lat || !lng || isNaN(lat) || isNaN(lng)) return false;

                return lat >= this.uintahBasinBounds.south &&
                       lat <= this.uintahBasinBounds.north &&
                       lng >= this.uintahBasinBounds.west &&
                       lng <= this.uintahBasinBounds.east;
            });

            const processedStations = basinStations.map(station => ({
                id: station.Id,
                name: station.StationName,
                lat: parseFloat(station.Latitude),
                lng: parseFloat(station.Longitude),
                airTemperature: station.AirTemperature,
                surfaceTemp: station.SurfaceTemp,
                subSurfaceTemp: station.SubSurfaceTemp,
                surfaceStatus: station.SurfaceStatus,
                relativeHumidity: station.RelativeHumidity,
                dewpointTemp: station.DewpointTemp,
                precipitation: station.Precipitation,
                windSpeedAvg: station.WindSpeedAvg,
                windSpeedGust: station.WindSpeedGust,
                windDirection: station.WindDirection,
                source: station.Source,
                cached: false,
                lastUpdated: this.udotTimestamp(station.LastUpdated),
                condition: this.determineStationCondition(station)
            }));

            this.rememberFutureStamps(processedStations, Date.now());
            return processedStations;
        } catch (error) {
            console.error('Error fetching UDOT weather stations:', error);
            throw error;
        }
    }

    fetchUDOTRestAreas({ refresh = false } = {}) {
        return this.udotFeed('udot_rest_areas', HELD_SECONDS.infrequent, refresh, () => this.loadUDOTRestAreas());
    }

    async loadUDOTRestAreas() {
        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/restareas?key=${this.udotApiKey}&format=json`;
            const data = await fetchJson(url, {
                headers: {
                    'Accept': 'application/json'
                }
            });

            // Filter rest areas for Uintah Basin area
            const basinRestAreas = data.filter(restArea => {
                const lat = parseFloat(restArea.Latitude);
                const lng = parseFloat(restArea.Longitude);

                // Only include rest areas with valid coordinates
                if (!lat || !lng || isNaN(lat) || isNaN(lng)) return false;

                return lat >= this.uintahBasinBounds.south &&
                       lat <= this.uintahBasinBounds.north &&
                       lng >= this.uintahBasinBounds.west &&
                       lng <= this.uintahBasinBounds.east;
            });

            const processedRestAreas = basinRestAreas.map(restArea => {
                const reportedCount = value => {
                    const count = Number.parseInt(value, 10);
                    return Number.isFinite(count) && count >= 0 ? count : null;
                };
                const carStalls = reportedCount(restArea.CarStalls);
                const truckStalls = reportedCount(restArea.TruckStalls);
                return {
                    id: restArea.Id,
                    name: restArea.Name,
                    lat: parseFloat(restArea.Latitude),
                    lng: parseFloat(restArea.Longitude),
                    location: restArea.Location,
                    yearBuilt: restArea.YearBuilt,
                    carStalls,
                    truckStalls,
                    nearestCommunities: restArea.NearestCommunities,
                    imageUrl: restArea.ImageUrl,
                    totalStalls: carStalls !== null && truckStalls !== null ? carStalls + truckStalls : null
                };
            });

            return processedRestAreas;
        } catch (error) {
            // Thrown, not answered with an empty list: no answer is not "no rest areas".
            console.error('Error fetching UDOT rest areas:', error);
            throw error;
        }
    }

    determineStationCondition(station) {
        const surfaceStatus = (station.SurfaceStatus || '').toLowerCase();
        const surfaceTemp = parseFloat(station.SurfaceTemp);
        const airTemp = parseFloat(station.AirTemperature);
        const precipitation = (station.Precipitation || '').toLowerCase();
        const windSpeed = parseFloat(station.WindSpeedAvg);
        // 0 °F is a temperature: a bare `surfaceTemp &&` read it as no reading.
        const freezing = Number.isFinite(surfaceTemp) && surfaceTemp <= 32;

        let condition = 'gray';
        let status = 'No Data';
        let reason = 'Road surface not reported';

        // Check for dangerous conditions
        if (surfaceStatus.includes('ice') || surfaceStatus.includes('icy')) {
            condition = 'red';
            status = 'Icy Surface';
            reason = 'Icy road surface detected';
        } else if (surfaceStatus.includes('snow') || precipitation.includes('snow')) {
            if (freezing) {
                condition = 'red';
                status = 'Snow/Ice Risk';
                reason = 'Snow with freezing surface temperature';
            } else {
                condition = 'yellow';
                status = 'Snow Present';
                reason = 'Snow on road surface';
            }
        } else if (surfaceStatus.includes('wet') && freezing) {
            condition = 'red';
            status = 'Freezing Wet';
            reason = 'Wet surface at freezing temperature';
        } else if (surfaceStatus.includes('wet') || precipitation.includes('light') || precipitation.includes('moderate')) {
            condition = 'yellow';
            status = 'Wet Surface';
            reason = 'Wet road conditions';
        } else if (surfaceStatus.includes('slush') && freezing) {
            // Slush already holds ice, so at or below 32 °F it is no safer than freezing wet
            // pavement (issue 503, John, 14 Dec 2026). The Road Surface card reads it the same way.
            condition = 'red';
            status = 'Freezing Slush';
            reason = 'Slush on road surface at or below 32 °F';
        } else if (surfaceStatus.includes('slush') || surfaceStatus.includes('damp')) {
            // UDOT also sends "Slushy" and "Damp": caution, as the page's Road Surface card reads
            // them (getSurfaceReport in ConditionCards.js). Damp is yellow at any temperature.
            const slush = surfaceStatus.includes('slush');
            condition = 'yellow';
            status = slush ? 'Slushy Surface' : 'Damp Surface';
            reason = slush ? 'Slush on road surface' : 'Damp road surface';
        } else if (windSpeed && windSpeed > 25) {
            condition = 'yellow';
            status = 'High Winds';
            reason = `Strong winds at ${windSpeed} mph`;
        } else if (surfaceStatus.includes('dry')) {
            condition = 'green';
            status = 'Clear';
            reason = 'Dry road surface';
        }

        return { condition, status, reason };
    }

    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 3958.8;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                  Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                  Math.sin(dLon/2) * Math.sin(dLon/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        return R * c;
    }

    getDistanceToSegment(station, coordinates) {
        let minDistance = Infinity;
        for (const coord of coordinates) {
            const distance = this.calculateDistance(
                station.lat, station.lng,
                coord[0], coord[1]
            );
            if (distance < minDistance) {
                minDistance = distance;
            }
        }
        return minDistance;
    }

    getWorstCondition(conditions) {
        if (!conditions || conditions.length === 0) {
            return { condition: 'gray', status: 'No Data', reason: 'No station data' };
        }

        // Worst known level wins; a known green beats gray, so the answer never
        // depends on the order of the inputs.
        for (const level of ['red', 'yellow', 'green']) {
            const match = conditions.find(c => c.condition === level);
            if (match) return match;
        }
        return conditions[0];
    }

    async fetchSnowPlows({ refresh = false } = {}) {
        const plows = await this.udotFeed('udot_snow_plows', HELD_SECONDS.frequent, refresh, () => this.loadSnowPlows());
        // How long ago UDOT heard from each plow is worked out at the time of asking: the list
        // is held for minutes, and "2 minutes ago" must not stay on a plow for six.
        return plows.map(plow => {
            const heard = Date.parse(plow.lastUpdated) / 1000;
            return {
                ...plow,
                lastUpdateMinutesAgo: Math.floor((Date.now() / 1000 - heard) / 60),
                isActive: this.isPlowActive(heard),
                status: this.getPlowStatus(heard)
            };
        });
    }

    async loadSnowPlows() {
        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/servicevehicles?key=${this.udotApiKey}&format=json`;
            const plows = await fetchJson(url, {
                headers: {
                    'Accept': 'application/json',
                    'User-Agent': this.nwsUserAgent
                }
            });

            // Filter for Uintah Basin area
            const basinPlows = plows.filter(plow => {
                const lat = plow.Latitude;
                const lng = plow.Longitude;
                return lat >= this.uintahBasinBounds.south &&
                       lat <= this.uintahBasinBounds.north &&
                       lng >= this.uintahBasinBounds.west &&
                       lng <= this.uintahBasinBounds.east;
            });

            // Process plow data
            const processedPlows = basinPlows.map(plow => {
                const route = plow.EncodedPolyline ? decodePolyline(plow.EncodedPolyline) : [];

                return {
                    id: plow.Id,
                    name: plow.Name || `Plow ${plow.Owner}`,
                    fleetId: plow.Owner,
                    bearing: this.bearingLabel(plow.Bearing),
                    bearingAngle: this.bearingToAngle(plow.Bearing),
                    latitude: plow.Latitude,
                    longitude: plow.Longitude,
                    lastUpdated: new Date(plow.LastUpdated * 1000).toISOString(),
                    route: route
                };
            });

            return processedPlows;
        } catch (error) {
            // Thrown, not answered with an empty list: no answer is not "no plows".
            console.error('Error fetching snow plows:', error);
            throw error;
        }
    }

    bearingToAngle(bearing) {
        const bearingMap = {
            'North': 0,
            'North East': 45,
            'East': 90,
            'South East': 135,
            'South': 180,
            'South West': 225,
            'West': 270,
            'North West': 315
        };
        if (Object.hasOwn(bearingMap, bearing)) return bearingMap[bearing];
        // UDOT's docs give compass words, but the feed sends degrees ("332"). Unknown is null, not north.
        const degrees = bearing == null || String(bearing).trim() === '' ? NaN : Number(bearing);
        return Number.isFinite(degrees) ? ((degrees % 360) + 360) % 360 : null;
    }

    bearingLabel(bearing) {
        const angle = this.bearingToAngle(bearing);
        if (angle === null) return 'Unknown';
        const points = ['North', 'North East', 'East', 'South East', 'South', 'South West', 'West', 'North West'];
        return `${points[Math.round(angle / 45) % 8]} (${Math.round(angle)}°)`;
    }

    isPlowActive(lastUpdatedUnix) {
        const lastUpdate = new Date(lastUpdatedUnix * 1000);
        const now = new Date();
        const minutesAgo = (now - lastUpdate) / 60000;
        return minutesAgo <= 15; // Consider active if updated within 15 minutes
    }

    getPlowStatus(lastUpdatedUnix) {
        const lastUpdate = new Date(lastUpdatedUnix * 1000);
        const now = new Date();
        const minutesAgo = (now - lastUpdate) / 60000;

        if (minutesAgo <= 5) return 'active';
        if (minutesAgo <= 15) return 'recent';
        if (minutesAgo <= 60) return 'idle';
        return 'inactive';
    }

    fetchMountainPasses({ refresh = false } = {}) {
        return this.udotFeed('udot_mountain_passes', HELD_SECONDS.infrequent, refresh, () => this.loadMountainPasses());
    }

    async loadMountainPasses() {
        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/mountainpasses?key=${this.udotApiKey}&format=json`;
            const passes = await fetchJson(url, {
                headers: {
                    'Accept': 'application/json',
                    'User-Agent': this.nwsUserAgent
                }
            });

            // Filter for passes near or relevant to Uintah Basin
            // Include passes that affect access to the region
            const relevantPasses = passes.filter(pass => {
                const lat = pass.Latitude;
                const lng = pass.Longitude;

                // Extended bounds to include mountain passes that affect basin access
                const extendedBounds = {
                    north: 41.0,
                    south: 39.5,
                    east: -108.5,
                    west: -111.5
                };

                return lat >= extendedBounds.south &&
                       lat <= extendedBounds.north &&
                       lng >= extendedBounds.west &&
                       lng <= extendedBounds.east;
            });

            // Process pass data
            const processedPasses = relevantPasses.map(pass => ({
                id: pass.Id,
                name: pass.Name,
                roadway: pass.Roadway,
                latitude: pass.Latitude,
                longitude: pass.Longitude,
                elevation: pass.MaxElevation ? `${pass.MaxElevation} ft` : 'Unknown',
                elevationFeet: parseInt(pass.MaxElevation) || 0,

                // Weather conditions (raw values for client-side unit conversion)
                airTemperature: pass.AirTemperature ? parseFloat(pass.AirTemperature) : null,
                windSpeed: pass.WindSpeed ? parseFloat(pass.WindSpeed) : null,
                windGust: pass.WindGust ? parseFloat(pass.WindGust) : null,
                windDirection: pass.WindDirection || null,
                surfaceTemp: pass.SurfaceTemp ? parseFloat(pass.SurfaceTemp) : null,
                surfaceStatus: pass.SurfaceStatus || 'Unknown',
                visibility: pass.Visibility || null,

                // Seasonal closure info
                seasonalRoute: pass.SeasonalRouteName,
                seasonalClosureTitle: pass.SeasonalClosureTitle,
                seasonalInfo: this.processSeasonalInfo(pass.SeasonalInfo),

                // Additional info
                stationName: pass.StationName,
                cameraId: pass.CameraId,
                forecasts: pass.Forecasts,

                // Determine overall status
                status: this.determinePassStatus(pass),
                severity: this.determinePassSeverity(pass)
            }));

            // Sort by elevation (highest first)
            processedPasses.sort((a, b) => b.elevationFeet - a.elevationFeet);

            return processedPasses;
        } catch (error) {
            // Thrown, not answered with an empty list: no answer is not "no passes".
            console.error('Error fetching mountain passes:', error);
            throw error;
        }
    }

    processSeasonalInfo(seasonalInfo) {
        if (!seasonalInfo || !Array.isArray(seasonalInfo)) return null;

        return seasonalInfo.map(info => ({
            description: info.SeasonalClosureDescription,
            status: info.SeasonalClosureStatus,
            isOpen: info.SeasonalClosureStatus === 'OPEN',
            isClosed: info.SeasonalClosureStatus === 'CLOSED'
        }));
    }

    determinePassStatus(pass) {
        // Check seasonal closure first
        if (pass.SeasonalInfo && pass.SeasonalInfo.length > 0) {
            const closureStatus = pass.SeasonalInfo[0].SeasonalClosureStatus;
            if (closureStatus === 'CLOSED') return 'closed';
        }

        // Check surface conditions
        const surfaceStatus = (pass.SurfaceStatus || '').toLowerCase();
        if (surfaceStatus.includes('ice') || surfaceStatus.includes('snow')) {
            return 'hazardous';
        }

        // Check temperature
        const temp = parseInt(pass.AirTemperature);
        if (!isNaN(temp) && temp <= 32) {
            return 'caution';
        }

        // Check wind
        const windGust = parseInt(pass.WindGust);
        if (!isNaN(windGust) && windGust > 40) {
            return 'windy';
        }

        const reportedOpen = pass.SeasonalInfo?.some(info => info.SeasonalClosureStatus === 'OPEN');
        return reportedOpen || surfaceStatus.includes('dry') ? 'open' : 'unknown';
    }

    determinePassSeverity(pass) {
        const status = this.determinePassStatus(pass);

        switch(status) {
            case 'closed': return 'severe';
            case 'hazardous': return 'high';
            case 'caution': return 'moderate';
            case 'windy': return 'moderate';
            default: return 'low';
        }
    }

}

export default RoadWeatherService;
