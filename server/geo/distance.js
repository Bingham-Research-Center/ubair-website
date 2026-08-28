/**
 * Great-circle distance in statute miles.
 *
 * Three near-identical copies of this predate the file (snowDetectionService.js,
 * roadWeatherService.js, public/js/roads/utils.js), two of which disagree on
 * Earth's radius. They are left alone for now; new code should import this one
 * so the eventual consolidation has somewhere to land.
 */

const EARTH_RADIUS_MI = 3959;
const RAD = Math.PI / 180;

export function haversineMiles(lat1, lon1, lat2, lon2) {
    const la1 = parseFloat(lat1);
    const lo1 = parseFloat(lon1);
    const la2 = parseFloat(lat2);
    const lo2 = parseFloat(lon2);
    if (![la1, lo1, la2, lo2].every(Number.isFinite)) return NaN;

    const dLat = (la2 - la1) * RAD;
    const dLon = (lo2 - lo1) * RAD;
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(la1 * RAD) * Math.cos(la2 * RAD) * Math.sin(dLon / 2) ** 2;
    return EARTH_RADIUS_MI * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
