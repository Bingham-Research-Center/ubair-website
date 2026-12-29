import { buildRun, memberFiles, stampIso, stampMs } from './clyfarForecast.js';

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

export const PEAK_PREFIX = 'experiment_clyfar_peak_';

// The three days on either side of the initialization's Mountain date.
// Never join a trial to the latest forecast or use a seasonal pilot as a fallback.
export function peakComparison(file, stamp, now) {
    const ms = stampMs(stamp);
    const issued = Date.parse(file?.snapshotIssued);
    const candidate = file?.candidate;
    if (candidate !== undefined && (typeof candidate !== 'string'
        || !/^1\.2\.\d+-dev\.peak\.[1-9]\d*$/.test(candidate))) return null;
    if (!ms || ms > now || file?.schema !== 'clyfar.peak.v1' || file.stamp !== stamp
        || file.init !== stampIso(stamp) || !/^1\.2\.\d+$/.test(file.operational)
        || !/^[0-9a-f]{40}$/.test(file.commit)
        || ![file.snapshotSha256, file.inputSha256, file.projectionSha256].every((s) => /^[0-9a-f]{64}$/.test(s))
        || !/(?:Z|\+00:00)$/.test(file.snapshotIssued) || !(issued <= ms && ms - issued <= 3 * 3600000)
        || ![file.peaks, file.days].every((a) => Array.isArray(a) && a.length === 3)) return null;

    const denver = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Denver' }).format(ms);
    const date = (offset) => new Date(Date.parse(denver) + offset * 86400000).toISOString().slice(0, 10);
    const ppb = (n) => Number.isFinite(n) && n >= 0 && n <= 140;
    const { peaks, days, operational, init, snapshotIssued } = file;
    if (!peaks.every((p, i) => p?.date === date(i - 3) && Number.isInteger(p.hours)
        && p.hours >= 18 && p.hours <= 24 && ppb(p.ppb))) return null;
    const center = peaks.map((p) => p.ppb).sort((a, b) => a - b)[1];
    const departure = Math.max(-5, Math.min(5, center - 35));
    if (!days.every((d, i) => {
        if (d?.date !== date(i + 1) || !Number.isInteger(d.reporting) || d.reporting < 1 || d.reporting > 31
            || !Number.isInteger(d.eligible) || d.eligible < 0 || d.eligible > d.reporting
            || !ppb(d.control) || !ppb(d.trial) || !Number.isFinite(d.change)) return false;
        // Each eligible member gets the same shift. With an even tie the median is half of it.
        const shift = departure * 2 ** (-(i + 1) / 2);
        const expected = shift * (1 + Math.sign(2 * d.eligible - d.reporting)) / 2;
        const change = d.trial - d.control;
        // With a strict majority the two medians are fixed by the qualifying runs.
        if (2 * d.eligible > d.reporting && (d.control !== 35 || Math.abs(change - shift) > 0.005001)) return false;
        return Math.abs(expected - d.change) <= 0.005001
            && change >= Math.min(0, shift) - 0.01 && change <= Math.max(0, shift) + 0.01;
    }) || !days.some((d) => d.eligible)) return null;
    return { status: 'ok', init, operational, candidate, snapshotIssued, peaks, days };
}
