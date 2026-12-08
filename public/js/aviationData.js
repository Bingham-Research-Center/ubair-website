// The files the aviation page reads, each asked for once per visit and shared by every part
// that needs it: the Industry and Forecasters views both read the NBM file, but it is fetched
// once, and only when one of them is first opened (a hidden view loads nothing).
//
// Each loader resolves to the parsed file, or to null when this box has none or it cannot be
// read: a part with no file stays hidden, and nothing is ever filled in for it.

import { getLatestFilename } from './api.js';
import { crosswindPrefix } from './airports.js';

const cache = new Map();

/** The newest file of one product, parsed, or null. Asked for once. */
export function latestJson(dataType, prefix) {
    const key = `${dataType}/${prefix}`;
    if (!cache.has(key)) {
        cache.set(key, (async () => {
            try {
                const name = await getLatestFilename(prefix, dataType);
                const response = await fetch(`/api/static/${dataType}/${name}`, { cache: 'no-store' });
                if (!response.ok) throw new Error(`${name}: ${response.status}`);
                return await response.json();
            } catch (error) {
                // No file on this box is the ordinary state for a product not yet sent here.
                console.info(`aviation: no ${prefix} file`, error.message);
                return null;
            }
        })());
    }
    return cache.get(key);
}

export const observationsFile = () => latestJson('observations', 'map_obs_');
export const airportWxFile = () => latestJson('observations', 'airport_wx_');
export const nbmFile = () => latestJson('forecasts', 'forecast_nbm_airports_');
export const refsFile = () => latestJson('forecasts', 'forecast_refs_airports_');
export const crosswindFile = (id) => latestJson('forecasts', crosswindPrefix(id));
