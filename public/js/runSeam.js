// Where a town forecast changes from one model run to another.
//
// The towns answer is the newest hourly HRRR run and, after its last hour, the later hours of
// the newest 48-hour run (server/pointRuns.js). That second run started up to several hours
// earlier, so the page says where the change is: a line on the chart, and a few words wherever
// an hour from the older run is read out.
//
// Pure: nothing here touches the page.

import { mountainTime } from './mountainTime.js';

const HALF_HOUR_MS = 30 * 60 * 1000;

/**
 * The join in a forecast, from its `extended` entry: `{ fromMs, initMs, lineMs }`, or null
 * for a forecast that is one run. `fromMs` is the first hour that comes from the older run,
 * `initMs` is when that run started, and `lineMs` is where to draw the line: between the last
 * hour of the newest run and the first of the older one.
 */
export function runSeam(forecast) {
    const fromMs = Date.parse(forecast?.extended?.from);
    const initMs = Date.parse(forecast?.extended?.init_time);
    return Number.isFinite(fromMs) && Number.isFinite(initMs) ? { fromMs, initMs, lineMs: fromMs - HALF_HOUR_MS } : null;
}

/** Whether the hour at `t` comes from the older run. */
export const fromOlderRun = (seam, t) => seam !== null && Number.isFinite(t) && t >= seam.fromMs;

/** "the 5 PM run", or "the Fri 5 PM run" when it did not start today. */
export const olderRunName = (seam, now) => `the ${mountainTime(seam.initMs, now)} run`;
