/**
 * Canonical geographic extents for the Uinta Basin.
 *
 * Three nested rectangles, widest last:
 *
 *   BASIN_FLOOR       the winter-ozone airshed, roughly the valley bottom
 *   BASIN_PROPER      rectangular approximation of Duchesne + Uintah counties
 *   ROAD_SERVICE_AREA everything /roads covers, including the approach passes
 *
 * ROAD_SERVICE_AREA is deliberately much wider than the basin. It reaches Park
 * City, I-80 and Soldier Summit so that Daniels Summit, Indian Canyon and the
 * other passes controlling access to the basin stay on the map. Filtering UDOT
 * feeds through it is correct; calling the result "the Uinta Basin" is not.
 * That is what regionFor exists to disambiguate.
 *
 * BASIN_PROPER is a rectangle standing in for two non-rectangular counties, so
 * it over-includes a handful of high-Uinta sites near the crest (Wolf Creek
 * Pass, Bald Mountain Pass, SR-44 Moose Pond). Replacing it with a county
 * polygon would drop those; the rectangle is kept for now because it is
 * checkable by hand and cheap. BASIN_FLOOR has no such problem.
 *
 * Spelling: the landform is the Uinta Basin, the county is Uintah.
 */

export const BASIN_FLOOR = { north: 40.60, south: 39.95, east: -109.10, west: -110.70 };

export const BASIN_PROPER = { north: 40.90, south: 39.90, east: -109.05, west: -111.05 };

export const ROAD_SERVICE_AREA = { north: 41.0, south: 39.5, east: -108.5, west: -111.5 };

export const BASIN_CENTROID = { lat: 40.3033, lon: -109.7 };

export function inBox(lat, lon, box) {
    const la = parseFloat(lat);
    const lo = parseFloat(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return false;
    return la >= box.south && la <= box.north && lo >= box.west && lo <= box.east;
}

/**
 * Most specific region a point falls in: 'floor', 'basin', 'approach', or null
 * for anything outside the service area.
 */
export function regionFor(lat, lon) {
    if (inBox(lat, lon, BASIN_FLOOR)) return 'floor';
    if (inBox(lat, lon, BASIN_PROPER)) return 'basin';
    if (inBox(lat, lon, ROAD_SERVICE_AREA)) return 'approach';
    return null;
}
