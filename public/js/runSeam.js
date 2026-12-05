// Where a town forecast changes from one model run to another.
//
// The towns answer is the newest hourly HRRR run and, after its last hour, the later hours of
// the newest 48-hour run (server/pointRuns.js). That second run started up to several hours
// earlier, so the page says where the change is: a line on the chart, and a few words wherever
// an hour from the older run is read out.
//
// From when a 48-hour file lands until the next hourly file does (about 40 minutes, four times
// a day), the two files are the same run. The later hours are then that run's own: there is
// no change to mark, and the page names one run.
//
// Pure: nothing here touches the page.

import { mountainTime } from './mountainTime.js';

const HALF_HOUR_MS = 30 * 60 * 1000;

/**
 * The join in a forecast, from its `extended` entry: `{ fromMs, initMs, lineMs }`, or null
 * for a forecast that is one run: one with no later hours added, or whose later hours come
 * from a file of the run it already is. `fromMs` is the first hour that comes from the older
 * run, `initMs` is when that run started, and `lineMs` is where to draw the line: between the
 * last hour of the newest run and the first of the older one.
 */
export function runSeam(forecast) {
    const fromMs = Date.parse(forecast?.extended?.from);
    const initMs = Date.parse(forecast?.extended?.init_time);
    if (!Number.isFinite(fromMs) || !Number.isFinite(initMs)) return null;
    // Compared as times, not text: the two files need not write the same start the same way.
    if (Date.parse(forecast.init_time) === initMs) return null;
    return { fromMs, initMs, lineMs: fromMs - HALF_HOUR_MS };
}

/** Whether the hour at `t` comes from the older run. */
export const fromOlderRun = (seam, t) => seam !== null && Number.isFinite(t) && t >= seam.fromMs;

/** "the 5 PM run", or "the Fri 5 PM run" when it did not start today. */
export const olderRunName = (seam, now) => `the ${mountainTime(seam.initMs, now)} run`;
