// The contract for LLM forecast text ("llm_forecast/1"), shared by the upload route, which
// refuses a file that breaks it, and by the pages that render the text.
//
// A producer (brc-tools on CHPC) writes one JSON file per run per persona and uploads it to
// the llm_forecasts dataType. The site only renders: it holds no LLM key and never edits,
// shortens or completes the text. Each block of text belongs to a placement (where it goes on
// the site) and a tier (who it is written for). The full description, with an example file, is
// DATA_MANIFEST.json dataTypes.llm_forecasts and docs/WEBSITE-BRCTOOLS-CONTRACT.md §5d.
//
// Pure functions and constants only; importing this module has no side effects.

export const LLM_FORECAST_SCHEMA = 'llm_forecast/1';

// Reader tiers, in tab order. Every block opens on the first.
export const TIERS = Object.freeze(['public', 'industry', 'expert']);

// The two writers. The names stay in producer code, filenames and logs; the site's readers see
// "LLM forecast". cadenceHours is how often each runs; a block is hidden once its text is
// older than staleHours (two missed runs).
export const PERSONAS = Object.freeze({
    ffion: Object.freeze({ cadenceHours: 6, staleHours: 12 }),
    rhiannon: Object.freeze({ cadenceHours: 3, staleHours: 6 }),
});

// Where text goes, who writes each tier, and the word budget the producer writes to.
// Rhiannon writes for forecasters only, so she never appears under a public or industry tier.
const placement = (where, tiers) => Object.freeze({
    where,
    tiers: Object.freeze(Object.fromEntries(
        Object.entries(tiers).map(([tier, [persona, words]]) => [tier, Object.freeze({ persona, words })])
    )),
});

export const PLACEMENTS = Object.freeze({
    'home.summary': placement('Homepage, LLM forecast panel', {
        public: ['ffion', 35], industry: ['ffion', 60], expert: ['ffion', 60],
    }),
    'weather.discussion': placement('Top of /forecast_weather', {
        public: ['ffion', 40], industry: ['ffion', 150], expert: ['ffion', 400],
    }),
    'clyfar.summary': placement('Clyfar page, in ozone season', {
        public: ['ffion', 35], industry: ['ffion', 90], expert: ['ffion', 120],
    }),
    'aviation.summary': placement('Aviation page, beside the KVEL runway winds', {
        public: ['ffion', 35], industry: ['ffion', 90], expert: ['rhiannon', 120],
    }),
    'outlook.model_guidance': placement('AI technical discussion under an ozone outlook', {
        expert: ['ffion', 150],
    }),
    'outlook.observed_trends': placement('AI technical discussion under an ozone outlook', {
        expert: ['rhiannon', 150],
    }),
});

// The budgets are targets, not exact counts. A text more than half as long again as its budget
// is refused at upload: the site never truncates, so an overlong text would break its panel.
export const BUDGET_TOLERANCE = 1.5;

export function wordLimit(words) {
    return Math.ceil(words * BUDGET_TOLERANCE);
}

export function wordCount(text) {
    return typeof text === 'string' ? (text.trim().match(/\S+/g) || []).length : 0;
}

// A producer's clock may run a little ahead of the server's.
const FUTURE_SLACK_MS = 15 * 60 * 1000;
const MAX_SOURCES = 30;
const MAX_LINE_CHARS = 200;

const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/;
export const LLM_FORECAST_FILE_RE = /^llm_forecast_([a-z]+)_(\d{8})_(\d{4})Z\.json$/;

/** Milliseconds for "2026-12-03T12:10:00Z" or "2026-12-03T12:10Z"; null for anything else. */
export function parseUtc(value) {
    if (typeof value !== 'string' || !ISO_UTC_RE.test(value)) return null;
    const ms = Date.parse(value.length === 17 ? value.replace('Z', ':00Z') : value);
    return Number.isFinite(ms) ? ms : null;
}

/** "20261203_1210Z", the stamp a file issued at this instant carries in its name. */
export function fileStamp(ms) {
    const iso = new Date(ms).toISOString();
    return `${iso.slice(0, 10).replace(/-/g, '')}_${iso.slice(11, 16).replace(':', '')}Z`;
}

export function llmForecastFilename(persona, issuedMs) {
    return `llm_forecast_${persona}_${fileStamp(issuedMs)}.json`;
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isLine = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= MAX_LINE_CHARS;
// Tab, line feed and carriage return are fine in running text; no other control character is.
const hasControlChars = (text) => /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text);

// Day notes: days on a page's grid that the text points to, each with a short note, carried
// beside the placements as "day_notes": { "<placement>": [{ date, level, note }] }. Only the
// Clyfar page's all-runs grid takes them. The page frames that day's cell of that level and
// numbers the notes in date order. A note is about Clyfar, so it never calls a possibility a
// probability, a chance or a percentage.
export const DAY_NOTES = Object.freeze({
    'clyfar.summary': Object.freeze({
        persona: 'ffion',
        max: 3,
        words: 25,
        // Clyfar's four levels (CATEGORIES in clyfarModel.js; a test holds them equal).
        levels: Object.freeze(['background', 'moderate', 'elevated', 'extreme']),
        // A run's days start on the day it was run, or the day before in Mountain time, and go 16 on.
        daysBefore: 1,
        daysAfter: 16,
    }),
});
const NOTE_KEYS = Object.freeze(['date', 'level', 'note']);
const NOT_A_CHANCE = /probab|likel|\bchance|percent|%/i;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * Every reason one placement's day notes break the contract, or [] when they keep it.
 * `describes` is the file's: the notes are days of the Clyfar run it names.
 */
export function dayNoteErrors(placementKey, notes, describes) {
    const spec = DAY_NOTES[placementKey];
    const where = `"day_notes" for "${placementKey}"`;
    if (!Array.isArray(notes) || notes.length === 0 || notes.length > spec.max) {
        return [`${where} must list 1 to ${spec.max} notes.`];
    }
    const errors = [];
    const run = parseUtc(describes?.clyfar);
    if (run === null) errors.push(`${where} need "describes.clyfar": each note is a day of one Clyfar run.`);
    const runDay = run === null ? null : Date.parse(`${dayKey(run)}T00:00:00Z`);
    const seen = new Set();
    notes.forEach((entry, i) => {
        const at = `${where}, note ${i + 1}`;
        if (!isPlainObject(entry)) {
            errors.push(`${at} must be an object with "date", "level" and "note".`);
            return;
        }
        const extra = Object.keys(entry).filter((key) => !NOTE_KEYS.includes(key));
        if (extra.length) errors.push(`${at} has fields the contract does not know: ${extra.join(', ')}.`);
        const day = typeof entry.date === 'string' && DAY_RE.test(entry.date) ? Date.parse(`${entry.date}T00:00:00Z`) : NaN;
        if (!Number.isFinite(day) || dayKey(day) !== entry.date) {
            errors.push(`${at}: "date" must be a day such as "2026-12-23".`);
        } else if (runDay !== null && (day < runDay - spec.daysBefore * DAY_MS || day > runDay + spec.daysAfter * DAY_MS)) {
            errors.push(`${at}: "date" must be one of the run's days, ${dayKey(runDay - spec.daysBefore * DAY_MS)} to ${dayKey(runDay + spec.daysAfter * DAY_MS)}.`);
        }
        if (!spec.levels.includes(entry.level)) errors.push(`${at}: "level" must be one of: ${spec.levels.join(', ')}.`);
        if (typeof entry.note !== 'string' || entry.note.trim() === '') {
            errors.push(`${at}: "note" must be a non-empty string.`);
        } else {
            if (hasControlChars(entry.note) || /[\t\n\r]/.test(entry.note) || entry.note.length > MAX_LINE_CHARS) {
                errors.push(`${at}: "note" must be one line of plain text, ${MAX_LINE_CHARS} characters at most.`);
            }
            const count = wordCount(entry.note);
            if (count > spec.words) errors.push(`${at}: "note" is ${count} words; the limit is ${spec.words}.`);
            if (NOT_A_CHANCE.test(entry.note)) {
                errors.push(`${at}: "note" must not call a possibility a probability, a chance or a percentage (no "probab", "likel", "chance", "percent" or "%").`);
            }
        }
        const pair = `${entry.date}|${entry.level}`;
        if (seen.has(pair)) errors.push(`${at} marks a day and level already marked.`);
        seen.add(pair);
    });
    return errors;
}

/**
 * Check one parsed llm_forecast file.
 *
 * Returns `{ ok, errors }`. Every error is a sentence a producer can act on, and all of them
 * are reported at once, so a failed upload does not have to be retried once per mistake.
 * `filename` and `now` are optional: without them the name and future-time checks are skipped.
 */
export function validateLlmForecast(doc, { filename = null, now = null } = {}) {
    const errors = [];
    if (!isPlainObject(doc)) {
        return { ok: false, errors: ['The file must hold one JSON object.'] };
    }

    if (doc.schema !== LLM_FORECAST_SCHEMA) {
        errors.push(`"schema" must be "${LLM_FORECAST_SCHEMA}".`);
    }

    const persona = Object.hasOwn(PERSONAS, doc.persona) ? doc.persona : null;
    if (!persona) {
        errors.push(`"persona" must be one of: ${Object.keys(PERSONAS).join(', ')}.`);
    }

    const issued = parseUtc(doc.issued);
    if (issued === null) {
        errors.push('"issued" must be a UTC time such as "2026-12-03T12:10:00Z".');
    } else if (now !== null && issued > now + FUTURE_SLACK_MS) {
        errors.push('"issued" is in the future.');
    }

    const validUntil = parseUtc(doc.valid_until);
    if (validUntil === null) {
        errors.push('"valid_until" must be a UTC time such as "2026-12-04T00:10:00Z".');
    } else if (issued !== null && validUntil <= issued) {
        errors.push('"valid_until" must be later than "issued".');
    }

    if (!isPlainObject(doc.describes) || Object.keys(doc.describes).length === 0) {
        errors.push('"describes" must name at least one input and its time, e.g. {"gefs": "2026-12-03T06:00Z"}.');
    } else {
        for (const [input, time] of Object.entries(doc.describes)) {
            if (parseUtc(time) === null) {
                errors.push(`"describes.${input}" must be a UTC time such as "2026-12-03T06:00Z".`);
            }
        }
    }

    if (!isPlainObject(doc.generator) || !isLine(doc.generator.prompt_version) || !isLine(doc.generator.model)) {
        errors.push('"generator" must give "prompt_version" and "model" as short strings.');
    }

    if (!Array.isArray(doc.sources) || doc.sources.length === 0 || doc.sources.length > MAX_SOURCES
        || !doc.sources.every(isLine)) {
        errors.push(`"sources" must list 1 to ${MAX_SOURCES} short strings saying what the text was built from.`);
    }

    if (!isPlainObject(doc.placements) || Object.keys(doc.placements).length === 0) {
        errors.push('"placements" must hold at least one placement.');
    } else {
        for (const [key, tiers] of Object.entries(doc.placements)) {
            if (!Object.hasOwn(PLACEMENTS, key)) {
                errors.push(`Unknown placement "${key}". Known placements: ${Object.keys(PLACEMENTS).join(', ')}.`);
                continue;
            }
            if (!isPlainObject(tiers) || Object.keys(tiers).length === 0) {
                errors.push(`Placement "${key}" must hold at least one tier.`);
                continue;
            }
            for (const [tier, text] of Object.entries(tiers)) {
                const spec = Object.hasOwn(PLACEMENTS[key].tiers, tier) ? PLACEMENTS[key].tiers[tier] : null;
                const where = `"${key}" ${tier}`;
                if (!spec) {
                    errors.push(`${where}: this placement has no such tier `
                        + `(it takes ${Object.keys(PLACEMENTS[key].tiers).join(', ')}).`);
                    continue;
                }
                if (persona && spec.persona !== persona) {
                    errors.push(`${where} is written by ${spec.persona}, not ${persona}.`);
                    continue;
                }
                if (typeof text !== 'string' || text.trim() === '') {
                    errors.push(`${where} must be a non-empty string.`);
                    continue;
                }
                if (hasControlChars(text)) {
                    errors.push(`${where} contains control characters.`);
                }
                const count = wordCount(text);
                if (count > wordLimit(spec.words)) {
                    errors.push(`${where} is ${count} words; the budget is about ${spec.words} `
                        + `and the limit is ${wordLimit(spec.words)}.`);
                }
            }
        }
    }

    if (doc.day_notes !== undefined) {
        if (!isPlainObject(doc.day_notes) || Object.keys(doc.day_notes).length === 0) {
            errors.push('"day_notes", when given, must hold the notes of at least one placement.');
        } else {
            for (const [key, notes] of Object.entries(doc.day_notes)) {
                if (!Object.hasOwn(DAY_NOTES, key)) {
                    errors.push(`"day_notes" for "${key}": that placement takes none (only ${Object.keys(DAY_NOTES).join(', ')} does).`);
                } else if (persona && DAY_NOTES[key].persona !== persona) {
                    errors.push(`"day_notes" for "${key}" are written by ${DAY_NOTES[key].persona}, not ${persona}.`);
                } else {
                    errors.push(...dayNoteErrors(key, notes, doc.describes));
                }
            }
        }
    }

    if (filename !== null) {
        const match = LLM_FORECAST_FILE_RE.exec(filename);
        if (!match) {
            errors.push('The filename must look like llm_forecast_<persona>_YYYYMMDD_HHMMZ.json.');
        } else {
            if (persona && match[1] !== persona) {
                errors.push(`The filename says "${match[1]}" but "persona" is "${persona}".`);
            }
            if (issued !== null && `${match[2]}_${match[3]}Z` !== fileStamp(issued)) {
                errors.push(`The filename's time must match "issued": expected ${llmForecastFilename(persona ?? match[1], issued)}.`);
            }
        }
    }

    return { ok: errors.length === 0, errors };
}

// ── Showing a file: the guards every page applies ─────────────────────────────────────────
//
// The upload route has already refused a file that breaks the contract. These guards are about
// time: text that was right when it was written must not outlive the weather it describes.
// A block that fails a guard is not drawn at all. There is no placeholder and no "stale" badge:
// old forecast text with a warning beside it is still old forecast text. The one exception is
// JRL's (24 Dec 2026): on the Clyfar page a reader who steps back to an earlier forecast is shown
// the text written about that very forecast, labelled as such (earlierClyfarText, below).

const HOUR_MS = 60 * 60 * 1000;

/**
 * May text from this file be shown now? `{ show, reason }`.
 *
 *   'missing'      there is no file, or it is not an llm_forecast/1 file
 *   'expired'      now is past the file's own valid_until
 *   'stale'        it is older than its persona's staleHours (two missed runs)
 *   'future'       it claims to have been issued more than 15 minutes from now
 *   'older-run'    it describes an older GEFS cycle than the chart beside it
 *
 * `chartGefs` is the GEFS cycle (a UTC time string) that the page is showing next to the text,
 * if it shows one. Only GEFS is compared: HRRR runs hourly and the text is written every six
 * hours, so an HRRR comparison would hide the text almost all the time.
 */
export function fileState(doc, { now, chartGefs = null } = {}) {
    const hide = (reason) => ({ show: false, reason });
    if (!isPlainObject(doc) || doc.schema !== LLM_FORECAST_SCHEMA || !Object.hasOwn(PERSONAS, doc.persona)) {
        return hide('missing');
    }
    const issued = parseUtc(doc.issued);
    const validUntil = parseUtc(doc.valid_until);
    if (issued === null || validUntil === null) return hide('missing');
    if (issued > now + FUTURE_SLACK_MS) return hide('future');
    if (now >= validUntil) return hide('expired');
    if (now - issued > PERSONAS[doc.persona].staleHours * HOUR_MS) return hide('stale');

    const chart = parseUtc(chartGefs);
    const described = parseUtc(doc.describes?.gefs);
    if (chart !== null && described !== null && described < chart) return hide('older-run');
    return { show: true, reason: null };
}

/**
 * The text for one placement, tier by tier, from whichever persona owns each tier.
 *
 * `files` is `{ ffion, rhiannon }`: each the parsed latest file for that persona, or null.
 * Returns `{ tiers }` with only the tiers that have showable text, in tab order; each is
 * `{ tier, text, persona, issued, describes, sources }`. Returns null when no tier has any, in
 * which case the page draws nothing.
 */
export function placementText(placementKey, files, { now, chartGefs = null, chartClyfar = null, chartRunwayHrrr = null } = {}) {
    if (!Object.hasOwn(PLACEMENTS, placementKey)) return null;
    const isClyfar = placementKey === 'clyfar.summary';
    const clyfarRun = parseUtc(chartClyfar);
    if (isClyfar && clyfarRun === null) return null;
    const tiers = [];
    for (const tier of TIERS) {
        const spec = PLACEMENTS[placementKey].tiers[tier];
        if (!spec) continue;
        const doc = files?.[spec.persona];
        if (!fileState(doc, { now, chartGefs: isClyfar ? null : chartGefs }).show) continue;
        if (isClyfar && parseUtc(doc.describes?.clyfar) !== clyfarRun) continue;
        if (placementKey === 'aviation.summary' && spec.persona === 'rhiannon') {
            const run = parseUtc(chartRunwayHrrr);
            if (run === null || run !== parseUtc(doc.describes?.hrrr)) continue;
        }
        const text = doc.placements?.[placementKey]?.[tier];
        if (typeof text !== 'string' || text.trim() === '') continue;
        // A file that somehow got past the upload check with an overlong text is not shown:
        // the page never truncates, and a wall of text is worse than no block.
        if (hasControlChars(text) || wordCount(text) > wordLimit(spec.words)) continue;
        tiers.push({
            tier,
            text: text.trim(),
            persona: spec.persona,
            issued: doc.issued,
            describes: isPlainObject(doc.describes) ? { ...doc.describes } : {},
            sources: Array.isArray(doc.sources) ? doc.sources.filter(isLine) : [],
        });
    }
    return tiers.length > 0 ? { tiers } : null;
}

/**
 * The text one file holds about an earlier Clyfar run, for a reader who has stepped back to that
 * run on the Clyfar page (JRL, 24 Dec 2026): `{ tiers }` as placementText gives, or null.
 *
 * This is the one place old text is shown, and only beside the forecast it was written about:
 * the file must describe the very run on the page (`chartClyfar`). So the guards about time
 * (expired, stale) do not apply, and the page labels the text as written then. Every other
 * check is placementText's: the schema, the writer, the length, and a file from the future.
 */
export function earlierClyfarText(doc, { now, chartClyfar = null } = {}) {
    const placementKey = 'clyfar.summary';
    const run = parseUtc(chartClyfar);
    if (run === null || !isPlainObject(doc) || doc.schema !== LLM_FORECAST_SCHEMA || !Object.hasOwn(PERSONAS, doc.persona)) return null;
    const issued = parseUtc(doc.issued);
    if (issued === null || issued > now + FUTURE_SLACK_MS || parseUtc(doc.describes?.clyfar) !== run) return null;
    const tiers = [];
    for (const tier of TIERS) {
        const spec = PLACEMENTS[placementKey].tiers[tier];
        if (!spec || spec.persona !== doc.persona) continue;
        const text = doc.placements?.[placementKey]?.[tier];
        if (typeof text !== 'string' || text.trim() === '') continue;
        if (hasControlChars(text) || wordCount(text) > wordLimit(spec.words)) continue;
        tiers.push({
            tier,
            text: text.trim(),
            persona: spec.persona,
            issued: doc.issued,
            describes: isPlainObject(doc.describes) ? { ...doc.describes } : {},
            sources: Array.isArray(doc.sources) ? doc.sources.filter(isLine) : [],
        });
    }
    return tiers.length > 0 ? { tiers } : null;
}

/**
 * The day notes of one placement that may be drawn beside the Clyfar run on the page, as
 * `[{ date, level, note }]`, or [] for none. The same guards as its text: the persona's newest
 * file is current and describes the very run drawn. A file a box stored before it checked day
 * notes is checked again here, and shows none if any note breaks the contract.
 */
export function placementDayNotes(placementKey, files, { now, chartClyfar = null } = {}) {
    const spec = Object.hasOwn(DAY_NOTES, placementKey) ? DAY_NOTES[placementKey] : null;
    const run = parseUtc(chartClyfar);
    const doc = spec ? files?.[spec.persona] : null;
    if (!spec || run === null || !isPlainObject(doc) || !fileState(doc, { now }).show) return [];
    if (doc.persona !== spec.persona || parseUtc(doc.describes?.clyfar) !== run) return [];
    const notes = doc.day_notes?.[placementKey];
    if (notes === undefined || dayNoteErrors(placementKey, notes, doc.describes).length > 0) return [];
    return notes.map(({ date, level, note }) => ({ date, level, note: note.trim() }));
}
