// The weather map's model runs: which files the run picker offers, and what each is called.
// HRRR is the map's model. RRFS (NOAA's Rapid Refresh Forecast System, v1) is offered beside it
// in the Forecasters view only, once a file of it is on the box. The map shows one model at a
// time and names it, and never blends the two. Pure: forecast_weather.js does the fetching.

export const MAP_MODELS = Object.freeze({
    hrrr: Object.freeze({
        key: 'hrrr',
        name: 'HRRR',
        index: 'forecast_hrrr_surface_layers_index.json',
        prefix: 'forecast_hrrr_surface_layers_',
    }),
    rrfs: Object.freeze({
        key: 'rrfs',
        name: 'RRFS',
        index: 'forecast_rrfs_surface_layers_index.json',
        prefix: 'forecast_rrfs_surface_layers_',
    }),
});

const known = (model) => Object.hasOwn(MAP_MODELS, model);

/** The model's name for people ("HRRR", "RRFS"); HRRR for anything unknown. */
export const modelName = (model) => (known(model) ? MAP_MODELS[model].name : MAP_MODELS.hrrr.name);

/**
 * The runs an index lists, each marked with its model. A run whose file is not of that model's
 * family is left out, so an index can never put one model's file under the other's name.
 */
export function indexRuns(payload, model) {
    if (!known(model) || !Array.isArray(payload?.runs)) return [];
    const { prefix } = MAP_MODELS[model];
    return payload.runs
        .filter((run) => typeof run?.filename === 'string' && run.filename.startsWith(prefix))
        .map((run) => ({ ...run, model }));
}

/** The newest file of a model, as `/api/latest` names it, as a run list of one (or none). */
export function latestRun(filename, model) {
    if (!known(model) || typeof filename !== 'string' || !filename.startsWith(MAP_MODELS[model].prefix)) return [];
    return [{ filename, model }];
}

/**
 * The picker's runs: HRRR's first, so the first is always the map's own model at its newest
 * (the run every other view shows), then the other model's.
 */
export const pickerRuns = (hrrr, other = []) => [...hrrr, ...other];

/** The map's usual run length: every HRRR run, and RRFS's 3-hourly runs, end at hour 18. */
export const USUAL_LAST_HOUR = 18;

/** The last forecast hour an index entry lists, or null when it lists none. */
export function lastHour(run) {
    const hours = Array.isArray(run?.forecast_hours) ? run.forecast_hours.filter(Number.isInteger) : [];
    return hours.length > 0 ? Math.max(...hours) : null;
}

/**
 * ", to 84 h" for a run that goes past the usual 18 hours (RRFS's 00/06/12/18Z runs), so a
 * forecaster can tell the long runs in the picker; "" for every other run.
 */
export function lengthNote(run) {
    const last = lastHour(run);
    return last !== null && last > USUAL_LAST_HOUR ? `, to ${last} h` : '';
}

/** The model a run file says it is, else the model it was listed under, else HRRR. */
export function runModel(payload, run) {
    const said = typeof payload?.model === 'string' ? payload.model.toLowerCase() : null;
    if (known(said)) return said;
    return known(run?.model) ? run.model : 'hrrr';
}
