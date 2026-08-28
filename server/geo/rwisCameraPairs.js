/**
 * UDOT mounts a camera on the RWIS mast itself and names it accordingly, e.g.
 * "US-40 RWIS WB @ Myton / MP 105.3". Those cameras see the exact stretch of
 * road the sensor is measuring, which makes them the only camera/station pairs
 * safe to use as ground truth for road-surface labelling.
 *
 * UDOT publishes a CameraSource/CameraSourceId field on get/weatherstations but
 * leaves it null on every station statewide, so the name plus a tight distance
 * check is the only way to recover the relationship.
 *
 * Nearest-station-within-N-miles pairing is deliberately NOT done here. In the
 * basin a camera can sit two miles from a sensor and a thousand feet above it,
 * on the far side of a winter inversion, and be no kind of ground truth at all.
 *
 * Both inputs are the processed shapes produced by roadWeatherService
 * (fetchUDOTCameras / fetchUDOTWeatherStations), not raw UDOT records.
 */

import { haversineMiles } from './distance.js';

const RWIS_NAME = /\brwis\b/i;

// Captures 95 of the 96 RWIS-named cameras statewide and 12 of 12 in the basin.
// The lone straggler sits 0.88 mi out, which is too far to vouch for.
export const MAX_MAST_OFFSET_MI = 0.25;

const round2 = n => Math.round(n * 100) / 100;

/**
 * @param {Array} cameras  processed cameras: { id, name, roadway, lat, lng, region, views }
 * @param {Array} stations processed stations: { id, name, lat, lng, region, ... }
 * @returns {Array} one entry per station that has at least one mast camera
 */
export function resolveMastPairs(cameras = [], stations = []) {
    const mastCameras = cameras.filter(camera => RWIS_NAME.test(camera.name || ''));

    return stations.map(station => {
        const matched = mastCameras
            .map(camera => ({
                camera,
                offsetMiles: haversineMiles(station.lat, station.lng, camera.lat, camera.lng)
            }))
            .filter(({ offsetMiles }) => offsetMiles <= MAX_MAST_OFFSET_MI)
            .sort((a, b) => a.offsetMiles - b.offsetMiles);

        if (matched.length === 0) return null;

        return {
            stationId: station.id,
            stationName: station.name,
            lat: station.lat,
            lng: station.lng,
            region: station.region ?? null,
            offsetMiles: round2(matched[0].offsetMiles),
            cameras: matched.map(({ camera, offsetMiles }) => ({
                id: camera.id,
                name: camera.name,
                roadway: camera.roadway,
                offsetMiles: round2(offsetMiles),
                views: camera.views || []
            }))
        };
    }).filter(Boolean);
}
