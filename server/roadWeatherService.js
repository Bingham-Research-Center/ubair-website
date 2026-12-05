import fs from 'fs';
import path from 'path';
import fetch from 'node-fetch';
import NodeCache from 'node-cache';
import { FLOOR_BOX } from './statusLights.js';
import SnowDetectionService from './snowDetectionService.js';
import { fetchNWSGridpointForecast } from './nwsHelpers.js';
import { classifyUdotRoad, isMajorBasinRoute } from './roadConditionRules.js';
import { roadStationIsCurrent } from './statusLights.js';

const cache = new NodeCache({ stdTTL: 300 });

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

class RoadWeatherService {
    constructor(cameraAnalysisScheduler = null) {
        this.udotApiKey = process.env.UDOT_API_KEY || '';
        this.nwsUserAgent = 'BasinWX/1.0 (basinwx.com)';
        this.snowDetectionService = new SnowDetectionService();
        this.cameraAnalysisScheduler = cameraAnalysisScheduler;
        this.lastRoadConditionsUpdate = null;
        this.uintahBasinBounds = {
            north: 41.0,    // Expanded north to include more mountain areas
            south: 39.5,    // Expanded south for broader coverage
            east: -108.5,   // Expanded east
            west: -111.5    // Expanded west to include Daniels Summit area and mountain passes
        };
    }

    async fetchUDOTRoadConditions() {
        const cacheKey = 'udot_road_conditions';
        // A read inside the five-minute cache is a normal read of a healthy feed. `cached` is
        // for records served from a store after the feed has failed (#419); nothing here does.
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/roadconditions?key=${this.udotApiKey}&format=json`;
            const response = await fetch(url, {
                headers: {
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                throw new Error(`UDOT API error: ${response.status}`);
            }

            const data = await response.json();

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

            cache.set(cacheKey, processedRoads);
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

    async fetchOpenMeteoData(lat, lon) {
        const cacheKey = `openmeteo_${lat}_${lon}`;
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const url = `https://api.open-meteo.com/v1/forecast?` +
                `latitude=${lat}&longitude=${lon}` +
                `&current=temperature_2m,relative_humidity_2m,precipitation,rain,showers,snowfall,visibility,wind_speed_10m,wind_direction_10m` +
                `&hourly=temperature_2m,precipitation,snowfall,visibility` +
                `&timezone=America/Denver`;

            const response = await fetch(url);

            if (!response.ok) {
                throw new Error(`Open-Meteo API error: ${response.status}`);
            }

            const data = await response.json();

            const processedData = {
                current: {
                    temperature: data.current.temperature_2m,
                    humidity: data.current.relative_humidity_2m,
                    precipitation: data.current.precipitation,
                    snowfall: data.current.snowfall,
                    visibility: data.current.visibility,
                    windSpeed: data.current.wind_speed_10m,
                    windDirection: data.current.wind_direction_10m
                },
                hourly: data.hourly
            };

            cache.set(cacheKey, processedData);
            return processedData;
        } catch (error) {
            console.error('Error fetching Open-Meteo data:', error);
            return null;
        }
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

    async getRoadSegments() {
        const majorRoads = [
            {
                id: 'us40-vernal-roosevelt',
                name: 'US-40: Vernal to Roosevelt',
                route: 'US-40',
                coordinates: [
                    [40.4555, -109.5287],
                    [40.4500, -109.6000],
                    [40.4200, -109.7000],
                    [40.3800, -109.8000],
                    [40.3200, -109.9000],
                    [40.2999, -109.9890]
                ],
                nearestStations: []
            },
            {
                id: 'us191-vernal-duchesne',
                name: 'US-191: Vernal to Duchesne',
                route: 'US-191',
                coordinates: [
                    [40.4555, -109.5287],
                    [40.4000, -109.6500],
                    [40.3500, -109.8000],
                    [40.3000, -110.0000],
                    [40.2500, -110.2000],
                    [40.1632, -110.4026]
                ],
                nearestStations: []
            },
            {
                id: 'sr87-duchesne-roosevelt',
                name: 'SR-87: Duchesne to Roosevelt',
                route: 'SR-87',
                coordinates: [
                    [40.1632, -110.4026],
                    [40.2000, -110.3000],
                    [40.2500, -110.1500],
                    [40.2999, -109.9890]
                ],
                nearestStations: []
            },
            {
                id: 'sr121-vernal-manila',
                name: 'SR-121: Vernal to Manila',
                route: 'SR-121',
                coordinates: [
                    [40.4555, -109.5287],
                    [40.5500, -109.4500],
                    [40.6500, -109.4000]
                ],
                nearestStations: []
            }
        ];

        return majorRoads;
    }

    loadHRRRForecast() {
        const cacheKey = 'hrrr_road_forecast';
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const filePath = path.join(process.cwd(), 'public', 'api', 'static', 'road-forecast', 'latest.json');
            if (!fs.existsSync(filePath)) {
                return null;
            }

            const raw = fs.readFileSync(filePath, 'utf8');
            const forecast = JSON.parse(raw);

            // Reject if init_time is more than 3 hours old
            if (forecast.init_time) {
                const initAge = Date.now() - new Date(forecast.init_time).getTime();
                if (initAge > 3 * 60 * 60 * 1000) {
                    console.log('HRRR forecast too old, skipping');
                    return null;
                }
            }

            cache.set(cacheKey, forecast, 3600);
            return forecast;
        } catch (error) {
            console.warn('Could not load HRRR forecast:', error.message);
            return null;
        }
    }

    getHRRRConditionAtPoint(lat, lon, hrrrForecast) {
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

        // Extract first forecast hour
        const fc = nearest.forecasts?.[0] || nearest;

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
        if (hrrrForecast && segment.coordinates && segment.coordinates.length > 0) {
            const midIdx = Math.floor(segment.coordinates.length / 2);
            const midpoint = segment.coordinates[midIdx];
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
        const udotReportsRed = normalized.some(s => s.name === 'udot' && s.condition === 'red');

        // Threshold to final condition
        let condition, status;
        if (udotReportsRed) {
            condition = 'red';
            status = 'Dangerous';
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

    buildAdditionalRoadSegmentsFromHRRR(hrrrForecast) {
        if (!hrrrForecast) return [];

        // Road definitions for segments not covered by UDOT
        const additionalRoads = [
            {
                id: 'sr121',
                name: 'SR-121 (Vernal to Manila)',
                route: 'SR-121',
                waypoints: [
                    [40.4555, -109.5287],
                    [40.4900, -109.4600],
                    [40.5200, -109.4200],
                    [40.5500, -109.3900],
                    [40.5800, -109.3600],
                    [40.6100, -109.3300]
                ]
            }
        ];

        return additionalRoads.map(road => {
            // Sample HRRR at every waypoint, take worst-case
            const waypointConditions = road.waypoints
                .map(wp => {
                    const weather = this.getHRRRConditionAtPoint(wp[0], wp[1], hrrrForecast);
                    if (!weather) return null;
                    return this.estimateRoadCondition(road, weather);
                })
                .filter(Boolean);

            const worstCondition = waypointConditions.length > 0
                ? this.getWorstCondition(waypointConditions)
                : { condition: 'gray', status: 'No Data', reason: 'HRRR data unavailable' };

            // Build ensemble with only HRRR source (weight redistributes to 100%)
            const ensembleResult = this.computeEnsembleCondition([
                { name: 'hrrr', condition: worstCondition.condition, status: worstCondition.status, reason: worstCondition.reason, weight: 0.25 }
            ]);

            return {
                id: `hrrr-${road.id}`,
                name: road.name,
                route: road.route,
                coordinates: road.waypoints,
                overallCondition: ensembleResult,
                type: 'hrrr_estimated',
                source: 'HRRR',
                lastUpdated: hrrrForecast.init_time || null
            };
        });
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
                    lastUpdated: udotRoad.lastUpdated,
                    roadCondition: udotRoad.roadCondition,
                    weatherCondition: udotRoad.weatherCondition,
                    restriction: udotRoad.restriction
                };

                // Compute ensemble from all available sources
                const sources = this.gatherSourcesForSegment(segment, hrrrForecast, cameraSnowDetections, weatherStations);
                segment.overallCondition = this.computeEnsembleCondition(sources);

                return segment;
            });

            // 5. Build additional road segments from HRRR (roads not covered by UDOT)
            // HRRR has its own forecast layer. Do not fill an unavailable observed feed with it.
            const additionalSegments = udotRoads.length > 0 ? this.buildAdditionalRoadSegmentsFromHRRR(hrrrForecast) : [];

            const allRoadSegments = [...roadSegments, ...additionalSegments];

            return {
                status: sources.roads.status,
                sources,
                segments: allRoadSegments,
                cameras: cameras,
                // Everything is still sent, for the map. `basinFloor` marks what the Basin
                // summary may use: a camera on SR-150 at milepost 50 once made it say "Snow".
                stations: weatherStations.map(station => (
                    { ...station, basinFloor: onBasinFloor(station.lat, station.lng) })),
                cameraDetections: (Array.isArray(cameraSnowDetections) ? cameraSnowDetections : []).map(detection => (
                    { ...detection, basinFloor: onBasinFloor(detection.cameraLocation?.lat, detection.cameraLocation?.lng) })),
                hrrrAvailable: hrrrForecast !== null,
                totalRoads: allRoadSegments.length,
                totalCameras: cameras.length,
                totalStations: weatherStations.length,
                cameraAnalyzedLocations: Array.isArray(cameraSnowDetections) ? cameraSnowDetections.length : 0,
                monitoredRoads: roadSegments.length,
                additionalRoads: additionalSegments.length,
                lastUpdated: sources.roads.lastUpdated
            };
        } catch (error) {
            console.error('Error getting complete road data:', error);
            throw error;
        }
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

    async fetchUDOTCameras() {
        const cacheKey = 'udot_cameras';
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/cameras?key=${this.udotApiKey}&format=json`;
            const response = await fetch(url, {
                headers: {
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                throw new Error(`UDOT Cameras API error: ${response.status}`);
            }

            const data = await response.json();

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

            cache.set(cacheKey, processedCameras);
            return processedCameras;
        } catch (error) {
            console.error('Error fetching UDOT cameras:', error);
            throw error;
        }
    }

    async fetchUDOTWeatherStations() {
        const cacheKey = 'udot_weather_stations';
        // Only stations whose reading is current are returned, judged at the time of asking, so
        // a station that falls silent drops out even while the list is cached (#419).
        const current = stations => stations.filter(station => roadStationIsCurrent(station, Date.now()));
        const cached = cache.get(cacheKey);
        if (cached) return current(cached);

        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/weatherstations?key=${this.udotApiKey}&format=json`;
            const response = await fetch(url, {
                headers: {
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                throw new Error(`UDOT Weather Stations API error: ${response.status}`);
            }

            const data = await response.json();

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

            cache.set(cacheKey, processedStations);
            return current(processedStations);
        } catch (error) {
            console.error('Error fetching UDOT weather stations:', error);
            throw error;
        }
    }

    async fetchUDOTRestAreas() {
        const cacheKey = 'udot_rest_areas';
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/restareas?key=${this.udotApiKey}&format=json`;
            const response = await fetch(url, {
                headers: {
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                throw new Error(`UDOT Rest Areas API error: ${response.status}`);
            }

            const data = await response.json();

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

            // Cache for 1 hour (rest areas don't change frequently)
            cache.set(cacheKey, processedRestAreas, 3600);
            return processedRestAreas;
        } catch (error) {
            console.error('Error fetching UDOT rest areas:', error);
            return [];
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
        } else if (surfaceStatus.includes('slush') || surfaceStatus.includes('damp')) {
            // UDOT also sends "Slushy" and "Damp". Caution at any temperature, as the page's Road
            // Surface card already reads them (getSurfaceReport in ConditionCards.js).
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

    async fetchSnowPlows() {
        const cacheKey = 'udot_snow_plows';
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/servicevehicles?key=${this.udotApiKey}&format=json`;
            const response = await fetch(url, {
                headers: {
                    'Accept': 'application/json',
                    'User-Agent': this.nwsUserAgent
                }
            });

            if (!response.ok) {
                throw new Error(`UDOT Snow Plows API error: ${response.status}`);
            }

            const plows = await response.json();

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
                    bearing: plow.Bearing,
                    bearingAngle: this.bearingToAngle(plow.Bearing),
                    latitude: plow.Latitude,
                    longitude: plow.Longitude,
                    lastUpdated: new Date(plow.LastUpdated * 1000).toISOString(),
                    lastUpdateMinutesAgo: Math.floor((Date.now() - plow.LastUpdated * 1000) / 60000),
                    isActive: this.isPlowActive(plow.LastUpdated),
                    route: route,
                    status: this.getPlowStatus(plow.LastUpdated)
                };
            });

            // Cache for 1 minute (snow plows update frequently)
            cache.set(cacheKey, processedPlows, 60);
            return processedPlows;
        } catch (error) {
            console.error('Error fetching snow plows:', error);
            return [];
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
        return bearingMap[bearing] || 0;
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

    async fetchMountainPasses() {
        const cacheKey = 'udot_mountain_passes';
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const url = `https://www.udottraffic.utah.gov/api/v2/get/mountainpasses?key=${this.udotApiKey}&format=json`;
            const response = await fetch(url, {
                headers: {
                    'Accept': 'application/json',
                    'User-Agent': this.nwsUserAgent
                }
            });

            if (!response.ok) {
                throw new Error(`UDOT Mountain Passes API error: ${response.status}`);
            }

            const passes = await response.json();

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

            cache.set(cacheKey, processedPasses, 300); // Cache for 5 minutes
            return processedPasses;
        } catch (error) {
            console.error('Error fetching mountain passes:', error);
            return [];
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
