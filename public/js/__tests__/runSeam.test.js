import { fromOlderRun, olderRunName, runSeam } from '../runSeam.js';

// Where a town forecast changes from the newest hourly run to the older 48-hour run.

const EXTENDED = { from: '2026-11-20T21:00:00Z', init_time: '2026-11-20T00:00:00Z', hours: 27 };
const NOW = Date.parse('2026-11-20T05:25:00Z'); // 10:25 PM MST, Thu 19 Nov

describe('runSeam', () => {
    test('the first hour from the older run, when that run began, and where the line goes', () => {
        const seam = runSeam({ extended: EXTENDED });
        expect(seam.fromMs).toBe(Date.parse('2026-11-20T21:00:00Z'));
        expect(seam.initMs).toBe(Date.parse('2026-11-20T00:00:00Z'));
        // Halfway between the newest run's last hour (20Z) and the older run's first (21Z).
        expect(seam.lineMs).toBe(Date.parse('2026-11-20T20:30:00Z'));
    });

    test('none for a forecast that is one run, or whose join is not stated in full', () => {
        for (const forecast of [null, {}, { extended: null }, { extended: { from: EXTENDED.from } }, { extended: { ...EXTENDED, init_time: 'soon' } }]) {
            expect(runSeam(forecast)).toBeNull();
        }
    });

    test('which hours come from the older run', () => {
        const seam = runSeam({ extended: EXTENDED });
        expect(fromOlderRun(seam, seam.fromMs - 3600000)).toBe(false);
        expect(fromOlderRun(seam, seam.fromMs)).toBe(true);
        expect(fromOlderRun(seam, seam.fromMs + 3600000)).toBe(true);
        expect(fromOlderRun(null, seam.fromMs)).toBe(false);
        expect(fromOlderRun(seam, NaN)).toBe(false);
    });

    test('the older run is named by when it began, with its day once that is not today', () => {
        const seam = runSeam({ extended: EXTENDED });
        expect(olderRunName(seam, NOW)).toBe('the 5 PM run');
        expect(olderRunName(seam, NOW + 6 * 3600000)).toBe('the Thu 5 PM run');
    });
});
