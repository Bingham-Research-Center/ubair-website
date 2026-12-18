import { buildRun, memberFiles } from './clyfarForecast.js';

export const EXPERIMENT_PREFIX = 'experiment_clyfar_background_';
export const experimentalHost = (host, env) => env === 'development' && ['www.basinwx.dev', 'basinwx.dev'].includes(host);

// One immutable comparison. Neither side is ever joined to the newest operational run.
export function pairedRun(file, stamp, now) {
    const { init, control, experiment, centers, windows } = file ?? {};
    const valid = Date.parse(init);
    if (file?.schema !== 'clyfar.background.v1' || file.stamp !== stamp || !Number.isFinite(valid)
        || valid > now || new Date(valid).toISOString().replace(/[-:]/g, '').replace('T', '_').replace('00.000Z', 'Z') !== stamp
        || !/^[0-9a-f]{40}$/.test(file.commit)
        || file.candidate !== '1.1.0-rc.1' || !/^1\.0\.\d+$/.test(file.operational)
        || ![file.inputSha256, file.lookupSha256, file.projectionSha256].every((s) => /^[0-9a-f]{64}$/.test(s))
        || !(Date.parse(file.trainingCutoff) < valid)) return null;

    const dates = control?.possibilityDocs?.[0]?.forecast_dates;
    const tags = memberFiles(stamp).map((f) => f.member);
    const days = dates?.length;
    if (!Array.isArray(dates) || !days || days > 18 || dates.some((date, d) => d && date <= dates[d - 1])
        || !Array.isArray(centers) || centers.length !== days || !centers.every(Number.isFinite)
        || !Array.isArray(windows) || windows.length !== days || !windows.every((n) => [0, 31, 61].includes(n))) return null;
    const values = (a) => Array.isArray(a) && a.length === days && a.every((x) => x === null || Number.isFinite(x));
    for (const side of [control, experiment]) {
        for (const docs of [side?.possibilityDocs, side?.scenarioDocs]) {
            if (!Array.isArray(docs) || docs.length !== tags.length || !docs.every((doc, i) => (
                doc?.metadata?.member === tags[i] && doc.metadata.init_datetime === init
                && JSON.stringify(doc.forecast_dates) === JSON.stringify(dates)))) return null;
        }
        if (![50, 60, 75].every((t) => {
            const share = side.exceedance?.exceedance_probabilities?.[t + 'ppb'];
            return values(share) && share.every((x) => x === null || (x >= 0 && x <= 1));
        })) return null;
        if (!side.scenarioDocs.every((doc) => ['p10', 'p50', 'p90'].every((p) => values(doc.scenarios?.[p])))
            || !side.possibilityDocs.every((doc) => ['background', 'moderate', 'elevated', 'extreme'].every((c) => (
                values(doc.heatmap?.[c]) && doc.heatmap[c].every((x) => x === null || (x >= 0 && x <= 1)))))) return null;
    }
    // An unsupported member-day stays blank on both sides.
    if (control.scenarioDocs.some((doc, i) => ['p10', 'p50', 'p90'].some((p) =>
        doc.scenarios[p].some((x, d) => (x === null) !== (experiment.scenarioDocs[i].scenarios[p][d] === null))))) return null;
    const a = buildRun({ ...control, init, stamp });
    const b = buildRun({ ...experiment, init, stamp });
    if (![a, b].every((r) => r?.complete && r.summary.exceedance.members === tags.length)
        || JSON.stringify(a.members.possibility) !== JSON.stringify(b.members.possibility)) return null;
    return {
        status: 'ok', summary: { ...b.summary, status: 'ok' }, members: { ...b.members, status: 'ok' },
        control: { version: file.operational, scenarios: a.members.scenarios, exceedance: a.summary.exceedance },
        centers, windows, candidate: file.candidate, trainingCutoff: file.trainingCutoff, lookupSha256: file.lookupSha256,
    };
}
