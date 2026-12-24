// The Clyfar ozone forecast for /forecast_air_quality: which run to show, whether it is fresh
// enough to show at all, and its files folded into two answers.
//
// The producer (Clyfar v1, on CHPC) sends, four times a day in the winter ozone season:
//   forecast_possibility_heatmap_clyfarNNN_<stamp>.json    31 files, NNN = 000 to 030: for each
//       day, how possible each of four ozone categories is (0 to 1), in that member's run
//   forecast_percentile_scenarios_clyfarNNN_<stamp>.json   31 files: that member's 10th, 50th
//       and 90th percentile daily ozone, in ppb
//   forecast_exceedance_probabilities_<stamp>.json         the share of the 31 members whose
//       median is over 30, 50, 60 and 75 ppb, per day
//   forecast_clustering_summary_<stamp>.json               the members grouped into scenarios
//
// A possibility is not a probability: one member's four values for a day need not add to 1
// (a day can be fully possible as "background" and 0.8 possible as "moderate"). The site
// never turns one into the other. What it works out itself is said on the page: the mean of
// the members' possibilities, and how many members are above zero.
//
// The page can step back through the last eight runs (recentStamps), and its Forecasters view
// lines up Clyfar's shares from all eight by calendar date (historyRow). A member's number means
// nothing from one run to the next: GEFS draws new perturbations every cycle, so "clyfar003" at
// 06Z is not "clyfar003" at 12Z. Nothing here, and nothing on the page, compares one member
// across runs; only what all the members say on the same date.
//
// Pure: nothing here reads a file. server/routes/clyfarForecast.js does the reading.

export const CLYFAR_MEMBER_COUNT = 31;
export const CLYFAR_CATEGORIES = Object.freeze(['background', 'moderate', 'elevated', 'extreme']);
export const CLYFAR_PERCENTILES = Object.freeze(['p10', 'p50', 'p90']);
/** One of these arrives per run, so the newest of them names the newest run. */
export const EXCEEDANCE_PREFIX = 'forecast_exceedance_probabilities_';

/**
 * A run older than this is not shown. It is the page's rule from before this module
 * (STALE_RUN_DAYS in public/js/clyfarRuns.js): in season a run arrives every six hours, so
 * three days without one is not a late upload.
 */
export const CLYFAR_STALE_AFTER_HOURS = 72;

/**
 * The forecasts the page can step through: the newest and the seven before it (JRL, 24 Dec
 * 2026), the same eight the LLM outlook compares. A run starts every six hours.
 */
export const CLYFAR_RECENT_RUNS = 8;
export const CLYFAR_CYCLE_HOURS = 6;

const HOUR = 60 * 60 * 1000;
// A clock a little ahead of ours is not a run from the future.
const FUTURE_SLACK_MS = HOUR;
const STAMP_RE = /^forecast_exceedance_probabilities_(\d{8}_\d{4}Z)\.json$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const CLYFAR_MESSAGES = Object.freeze({
    none: 'No Clyfar ozone forecast has been received.',
    stale: 'The newest Clyfar ozone forecast is too old to show.',
    future: 'The newest Clyfar ozone forecast is dated in the future, so it is not shown.',
    unreadable: 'The Clyfar ozone forecast could not be read.',
});

/** The time stamp in an exceedance file's name, "20261205_0600Z", or null. */
export function runStamp(filename) {
    return STAMP_RE.exec(String(filename ?? ''))?.[1] ?? null;
}

const STAMP_PARTS_RE = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})Z$/;

/** When the run stamped "20261205_0600Z" started, in milliseconds, or null for anything else. */
export function stampMs(stamp) {
    const match = STAMP_PARTS_RE.exec(String(stamp ?? ''));
    if (!match) return null;
    const [year, month, day, hour, minute] = match.slice(1).map(Number);
    const ms = Date.UTC(year, month - 1, day, hour, minute);
    return stampAt(ms) === stamp ? ms : null;
}

/** "20261205_0600Z" for a time in milliseconds. */
export function stampAt(ms) {
    const iso = new Date(ms).toISOString();
    return `${iso.slice(0, 10).replace(/-/g, '')}_${iso.slice(11, 16).replace(':', '')}Z`;
}

/** "2026-12-05T06:00:00Z", as Clyfar writes a run's start, for a stamp; null for anything else. */
export function stampIso(stamp) {
    const ms = stampMs(stamp);
    return ms === null ? null : new Date(ms).toISOString().replace('.000Z', 'Z');
}

export const exceedanceFile = (stamp) => `${EXCEEDANCE_PREFIX}${stamp}.json`;

/**
 * The stamps of the newest run and of the cycles before it, newest first: eight in all. A
 * request names a run only by one of these, so no address reaches any other file.
 */
export function recentStamps(newest, count = CLYFAR_RECENT_RUNS) {
    const ms = stampMs(newest);
    if (ms === null) return [];
    return Array.from({ length: count }, (_, back) => stampAt(ms - back * CLYFAR_CYCLE_HOURS * HOUR));
}

/**
 * Whether a run that started at `initMs` may be shown at `now`:
 * `{ status: 'ok' }` or `{ status: 'unavailable', reason: 'none' | 'stale' | 'future' }`.
 */
export function clyfarState(initMs, now) {
    if (!Number.isFinite(initMs)) return { status: 'unavailable', reason: 'none' };
    if (initMs > now + FUTURE_SLACK_MS) return { status: 'unavailable', reason: 'future' };
    if (now - initMs > CLYFAR_STALE_AFTER_HOURS * HOUR) return { status: 'unavailable', reason: 'stale' };
    return { status: 'ok' };
}

const memberTag = (i) => `clyfar${String(i).padStart(3, '0')}`;

/** The two files of each member of the run stamped `stamp`: `[{ member, possibility, scenarios }]`. */
export function memberFiles(stamp, count = CLYFAR_MEMBER_COUNT) {
    return Array.from({ length: count }, (_, i) => ({
        member: memberTag(i),
        possibility: `forecast_possibility_heatmap_${memberTag(i)}_${stamp}.json`,
        scenarios: `forecast_percentile_scenarios_${memberTag(i)}_${stamp}.json`,
    }));
}

export const clusteringFile = (stamp) => `forecast_clustering_summary_${stamp}.json`;

const validDates = (dates) => Array.isArray(dates) && dates.length > 0 && dates.every((date) => DATE_RE.test(date));
const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, i) => value === b[i]);
const numbers = (values, length) => Array.from({ length }, (_, i) => (Number.isFinite(values?.[i]) ? values[i] : null));
/** A possibility or a share: a number from 0 to 1, or null. */
const unit = (value) => (Number.isFinite(value) && value >= 0 && value <= 1 ? value : null);
const units = (values, length) => Array.from({ length }, (_, i) => unit(values?.[i]));
const round = (value, places) => Number(value.toFixed(places));

/**
 * The member files of one run as one object, or null when no member can be used:
 * `{ dates, members, possibility: { <category>: [[...], ...] }, scenarios: { p10, p50, p90 } }`,
 * one list per member in the order of `members`, one value per date.
 *
 * `possibilityDocs` and `scenarioDocs` are one parsed file per member, or null for a file that
 * is missing or unreadable. A member is left out, never patched, when its possibility file is
 * absent, is from another run than `init`, or does not share the first member's dates. A
 * member whose percentile file cannot be used keeps its possibilities and has nulls for ppb.
 * A value outside 0 to 1 is not a possibility and becomes null.
 */
export function bundleMembers(possibilityDocs, scenarioDocs, init) {
    const usable = (doc) => doc?.metadata?.init_datetime === init && typeof doc.metadata.member === 'string' && validDates(doc.forecast_dates);
    const kept = (Array.isArray(possibilityDocs) ? possibilityDocs : []).filter((doc) => usable(doc) && doc.heatmap && typeof doc.heatmap === 'object');
    if (kept.length === 0) return null;
    const dates = kept[0].forecast_dates;
    const members = kept.filter((doc) => sameList(doc.forecast_dates, dates));
    const scenarioOf = new Map((Array.isArray(scenarioDocs) ? scenarioDocs : [])
        .filter((doc) => usable(doc) && sameList(doc.forecast_dates, dates) && doc.scenarios && typeof doc.scenarios === 'object')
        .map((doc) => [doc.metadata.member, doc.scenarios]));
    return {
        dates,
        members: members.map((doc) => doc.metadata.member),
        possibility: Object.fromEntries(CLYFAR_CATEGORIES.map((category) => [category, members.map((doc) => units(doc.heatmap[category], dates.length))])),
        scenarios: Object.fromEntries(CLYFAR_PERCENTILES.map((p) => [p, members.map((doc) => numbers(scenarioOf.get(doc.metadata.member)?.[p], dates.length))])),
    };
}

/**
 * All the members at once, per category and date: `{ mean, above, counted }`.
 *
 *   mean      the mean of the members' possibilities (three decimal places), null with no member
 *   above     how many members give the category any possibility at all (above zero)
 *   counted   how many members have a value for that date
 *
 * These are the site's own sums, not Clyfar's, and the page says so.
 */
export function ensembleOf(bundle) {
    const mean = {};
    const above = {};
    let counted = bundle.dates.map(() => 0);
    for (const category of CLYFAR_CATEGORIES) {
        const rows = bundle.possibility[category];
        const have = bundle.dates.map((_, d) => rows.map((row) => row[d]).filter((value) => value !== null));
        mean[category] = have.map((values) => (values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length, 3) : null));
        above[category] = have.map((values) => (values.length ? values.filter((value) => value > 0).length : null));
        counted = counted.map((n, d) => Math.max(n, have[d].length));
    }
    return { mean, above, counted };
}

const text = (value) => (typeof value === 'string' && value.length <= 200 ? value : null);
const finite = (value) => (Number.isFinite(value) ? value : null);

/**
 * Clyfar's scenarios, each with the possibilities and ppb of the member that stands for it
 * (its medoid): `[{ id, kind, size, medoid, members, ozone, possibility, scenarios }]`, largest
 * first. Empty when there is no clustering file, it is from another run, or it cannot be read
 * against the members in hand. A cluster whose medoid is not among the members is left out.
 */
export function scenariosOf(clustering, bundle, stamp) {
    if (!clustering || clustering.init !== stamp || !Array.isArray(clustering.clusters)) return [];
    const scenarios = [];
    for (const cluster of clustering.clusters) {
        const at = bundle.members.indexOf(cluster?.medoid);
        if (at < 0 || !Array.isArray(cluster.members)) continue;
        scenarios.push({
            id: finite(cluster.id),
            kind: text(cluster.kind),
            size: cluster.members.length,
            medoid: cluster.medoid,
            members: cluster.members.filter((member) => bundle.members.includes(member)),
            ozone: { dominant: text(cluster.clyfar_ozone?.dominant_category), risk: text(cluster.clyfar_ozone?.risk_level) },
            possibility: Object.fromEntries(CLYFAR_CATEGORIES.map((category) => [category, bundle.possibility[category][at]])),
            scenarios: Object.fromEntries(CLYFAR_PERCENTILES.map((p) => [p, bundle.scenarios[p][at]])),
        });
    }
    return scenarios.sort((a, b) => b.size - a.size || a.id - b.id);
}

/**
 * The share of members over each of Clyfar's levels, per date, from its own file:
 * `{ thresholds: [30, 50, 60, 75], shares: { 30: [...], ... }, members }`, or null when the
 * file is from another run or does not share the members' dates.
 */
export function exceedanceOf(doc, dates, init) {
    if (doc?.metadata?.init_datetime !== init || !sameList(doc.forecast_dates, dates)) return null;
    const thresholds = (Array.isArray(doc.metadata.thresholds_ppb) ? doc.metadata.thresholds_ppb : []).filter(Number.isFinite);
    const shares = {};
    for (const threshold of thresholds) {
        const sent = doc.exceedance_probabilities?.[`${threshold}ppb`];
        if (Array.isArray(sent)) shares[threshold] = units(sent, dates.length);
    }
    const kept = thresholds.filter((threshold) => shares[threshold]);
    return kept.length ? { thresholds: kept, shares, members: finite(doc.metadata.num_members) } : null;
}

/**
 * One forecast's line of the history, from its exceedance file alone:
 * `{ run, stamp, source, members, dates, thresholds, shares }`, or null when the file is not
 * that run's or cannot be read. The shares are Clyfar's own, by the file's own dates: the page
 * lines the forecasts up by calendar date, never by how many days ahead a date was.
 */
export function historyRow(doc, stamp) {
    const init = doc?.metadata?.init_datetime;
    if (typeof init !== 'string' || stampMs(stamp) === null || Date.parse(init) !== stampMs(stamp) || !validDates(doc.forecast_dates)) return null;
    const dates = doc.forecast_dates;
    const thresholds = (Array.isArray(doc.metadata.thresholds_ppb) ? doc.metadata.thresholds_ppb : []).filter(Number.isFinite);
    const shares = {};
    for (const threshold of thresholds) {
        const sent = doc.exceedance_probabilities?.[`${threshold}ppb`];
        if (Array.isArray(sent)) shares[threshold] = units(sent, dates.length);
    }
    const kept = thresholds.filter((threshold) => shares[threshold]);
    if (kept.length === 0) return null;
    return { run: init, stamp, source: text(doc.metadata.data_source), members: finite(doc.metadata.num_members), dates, thresholds: kept, shares };
}

/**
 * The two answers for one run, from its parsed files (any of which may be null):
 *
 *   summary   for every view: the dates, all members at once (ensembleOf), Clyfar's exceedance
 *             shares and its scenarios
 *   members   for the Forecasters view only: every member's possibilities and ppb, which
 *             scenario each is in, and the clustering's own notes
 *
 * `complete` is false while the run's files are still landing, so the caller keeps the answer
 * only briefly. Null when no member file can be used.
 */
export function buildRun({ stamp, init, possibilityDocs, scenarioDocs, exceedance, clustering }) {
    const bundle = bundleMembers(possibilityDocs, scenarioDocs, init);
    if (!bundle) return null;
    const scenarios = scenariosOf(clustering, bundle, stamp);
    const source = text(possibilityDocs.find((doc) => doc?.metadata?.data_source)?.metadata.data_source);
    const base = { run: init, source, dates: bundle.dates, memberCount: bundle.members.length };
    const shares = exceedanceOf(exceedance, bundle.dates, init);
    return {
        complete: bundle.members.length === CLYFAR_MEMBER_COUNT && scenarios.length > 0 && shares !== null
            && bundle.scenarios.p50.every((row) => row.some((value) => value !== null)),
        summary: { ...base, ensemble: ensembleOf(bundle), exceedance: shares, scenarios },
        members: {
            ...base,
            members: bundle.members,
            ...(clustering?.init === stamp && clustering.scenario_tree
                ? { tree: readTree(clustering.scenario_tree, bundle) } : {}),
            possibility: bundle.possibility,
            scenarios: bundle.scenarios,
            assignment: Object.fromEntries(bundle.members.map((member) => [member, finite(clustering?.init === stamp ? clustering.member_assignment?.[member] : null)])),
            clustering: clustering?.init === stamp ? {
                schema: text(clustering.schema_version),
                spread: text(clustering.spread_summary),
                selectedK: finite(clustering.method?.stage_2?.selected_k),
                fallbackUsed: clustering.method?.stage_2?.fallback_used === true,
                activeDays: finite(clustering.method?.stage_1?.active_window?.active_days),
                totalDays: finite(clustering.method?.stage_1?.active_window?.total_days),
                weights: {
                    possibility: finite(clustering.method?.stage_2?.distance_weights?.possibility),
                    percentile: finite(clustering.method?.stage_2?.distance_weights?.percentile),
                },
            } : null,
        },
    };
}


/** Validate the optional review tree independently. Older runs retain their member picker. */
export function readTree(tree, bundle) {
    if (tree?.method !== 'dated_trajectories_v1' || !sameList(tree.dates, bundle.dates)) return null;
    const { members, background, unplaced, compared, patterns } = tree;
    if (![members, background, unplaced, compared].every(Array.isArray)) return null;
    const all = [...members, ...background, ...unplaced];
    if (!all.length || all.length > CLYFAR_MEMBER_COUNT || !sameList(all.sort(), [...bundle.members].sort())
        || new Set(all).size !== all.length || (members.length && !compared.length)) return null;
    const validDays = (days) => Array.isArray(days) && days.every((i, k) => Number.isInteger(i)
        && i >= 0 && i < bundle.dates.length && (!k || i > days[k - 1]));
    if (!validDays(compared) || compared.some((i) => members.some((name) =>
        !Number.isFinite(bundle.scenarios.p50[bundle.members.indexOf(name)][i])))) return null;
    if (!sameList(tree.reporting, bundle.dates.map((_, i) => bundle.scenarios.p50.filter((row) => Number.isFinite(row[i])).length))) return null;
    const labels = {};
    for (const name of all) {
        const pattern = patterns?.[name];
        if (!['quiet', 'brief', 'sustained', 'unavailable'].includes(pattern?.label)
            || !validDays(pattern.gaps) || !validDays(pattern.higher_days)) return null;
        const days = pattern.category_days;
        const peak = pattern.peak_category;
        const cats = CLYFAR_CATEGORIES.slice(1);
        if (days !== undefined) {
            if (!cats.every((c) => validDays(days?.[c]))) return null;
            const active = [...new Set(cats.flatMap((c) => days[c]))].sort((a, b) => a - b);
            if (!sameList(active, pattern.higher_days) || active.some((d) => pattern.gaps.includes(d))
                || (active.length ? !cats.includes(peak) || !days[peak].length : peak !== null)) return null;
        }
        labels[name] = { label: pattern.label, gaps: pattern.gaps, higher: pattern.higher_days,
            ...(days ? { days: Object.fromEntries(cats.map((c) => [c, days[c]])), peak } : {}) };
    }
    const support = hierarchy(tree.support, members);
    const p50 = hierarchy(tree.p50, members);
    return support && p50 ? { members, background, unplaced, compared, labels, support, p50 } : null;
}

function hierarchy(branch, members) {
    const { merges, stable_groups: groups, isolated } = branch ?? {};
    const n = members.length;
    if (![merges, groups, isolated].every(Array.isArray) || merges.length !== Math.max(0, n - 1)) return null;
    const nodes = members.map((name) => [name]);
    const open = new Set(members.map((_, i) => i));
    const joins = [];
    let last = 0;
    const frontiers = new Map();
    for (const merge of merges) {
        if (open.size <= 5) frontiers.set(open.size, [...open].sort((a, b) => a - b));
        if (!merge) return null;
        const { left, right, height, example } = merge;
        if (!open.delete(left) || !open.delete(right) || !Number.isFinite(height) || height < last) return null;
        const leaves = [...nodes[left], ...nodes[right]];
        if (!leaves.includes(example)) return null;
        last = height;
        open.add(nodes.length);
        nodes.push(leaves);
        joins.push({ left, right, height, example });
    }
    if (groups.some((i) => !Number.isInteger(i) || i < n || i >= nodes.length)
        || isolated.some((name) => !members.includes(name))) return null;
    const named = [...groups.flatMap((i) => nodes[i]), ...isolated];
    if (new Set(named).size !== named.length || (groups.length && named.length !== n)) return null;
    const cuts = [];
    if (branch.cuts !== undefined) {
        if (!Array.isArray(branch.cuts) || branch.cuts.length > 4) return null;
        for (const c of branch.cuts) {
            if (!c || !sameList(c.nodes, frontiers.get(c.k)) || cuts.some((item) => item.k === c.k)) return null;
            const low = joins[n - c.k - 1]?.height ?? 0;
            const high = joins[n - c.k].height;
            if (high <= low || !Number.isFinite(c.height) || Math.abs(c.height - (low + high) / 2) > .00001
                || unit(c.gap_fraction) === null || typeof c.eligible !== 'boolean'
                || (c.deletion_agreement !== null && unit(c.deletion_agreement) === null)) return null;
            const multi = c.nodes.filter((id) => id >= n);
            if (c.eligible && (multi.length < 2 || c.deletion_agreement !== 1)) return null;
            cuts.push({ k: c.k, groups: multi, isolated: c.nodes.filter((id) => id < n).map((id) => members[id]),
                height: c.height, gap: c.gap_fraction, agreement: c.deletion_agreement, eligible: c.eligible });
        }
        const chosen = cuts.find((c) => c.k === branch.selected_k);
        if (chosen ? !chosen.eligible || !sameList(chosen.groups, groups) || !sameList(chosen.isolated, isolated)
            : branch.selected_k !== Math.min(n, 1) || groups.length || cuts.some((c) => c.eligible)) return null;
    }
    return { groups, isolated, merges: joins, cuts, selectedK: branch.selected_k };
}
