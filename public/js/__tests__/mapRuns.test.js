import { MAP_MODELS, USUAL_LAST_HOUR, indexRuns, lastHour, latestRun, lengthNote, modelName, pickerRuns, runModel } from '../mapRuns.js';

const HRRR = 'forecast_hrrr_surface_layers_20261221_2000Z.json';
const RRFS = 'forecast_rrfs_surface_layers_20261221_1800Z.json';

describe('mapRuns', () => {
    test('each model names its own index and file family', () => {
        expect(MAP_MODELS.hrrr.index).toBe('forecast_hrrr_surface_layers_index.json');
        expect(MAP_MODELS.rrfs.index).toBe('forecast_rrfs_surface_layers_index.json');
        expect(RRFS.startsWith(MAP_MODELS.rrfs.prefix)).toBe(true);
        expect(RRFS.startsWith(MAP_MODELS.hrrr.prefix)).toBe(false);
    });

    test('an index gives its runs, each marked with the model', () => {
        const payload = { runs: [{ filename: RRFS, init_time: '2026-12-21T18:00:00Z' }] };
        expect(indexRuns(payload, 'rrfs')).toEqual([{ filename: RRFS, init_time: '2026-12-21T18:00:00Z', model: 'rrfs' }]);
    });

    test("an index never lists one model's file under the other's name", () => {
        const payload = { runs: [{ filename: HRRR }, { filename: RRFS }, { filename: 7 }, null] };
        expect(indexRuns(payload, 'rrfs').map((run) => run.filename)).toEqual([RRFS]);
        expect(indexRuns(payload, 'hrrr').map((run) => run.filename)).toEqual([HRRR]);
    });

    test('anything that is not an index gives no runs', () => {
        for (const payload of [null, undefined, {}, { runs: 'none' }, []]) {
            expect(indexRuns(payload, 'rrfs')).toEqual([]);
        }
        expect(indexRuns({ runs: [{ filename: RRFS }] }, 'nam')).toEqual([]);
    });

    test('the newest file by name is a run only when it is of that model', () => {
        expect(latestRun(RRFS, 'rrfs')).toEqual([{ filename: RRFS, model: 'rrfs' }]);
        expect(latestRun(null, 'rrfs')).toEqual([]);
        expect(latestRun(HRRR, 'rrfs')).toEqual([]);
    });

    test("HRRR's runs come first, so the first is always HRRR's newest", () => {
        const hrrr = [{ filename: HRRR, model: 'hrrr' }];
        const rrfs = [{ filename: RRFS, model: 'rrfs' }];
        expect(pickerRuns(hrrr, rrfs)).toEqual([...hrrr, ...rrfs]);
        expect(pickerRuns(hrrr)).toEqual(hrrr);
    });

    test('a run is named by what its file says, then by its listing', () => {
        expect(runModel({ model: 'rrfs' }, { model: 'hrrr' })).toBe('rrfs');
        expect(runModel({ model: 'RRFS' }, {})).toBe('rrfs');
        expect(runModel({}, { model: 'rrfs' })).toBe('rrfs');
        expect(runModel({ model: 'nam' }, {})).toBe('hrrr');
        expect(runModel(null, null)).toBe('hrrr');
        expect(modelName('rrfs')).toBe('RRFS');
        expect(modelName('hrrr')).toBe('HRRR');
        expect(modelName(undefined)).toBe('HRRR');
    });

    test('a long run says how far it goes; an 18-hour run says nothing', () => {
        const hours = (last) => Array.from({ length: last + 1 }, (_, h) => h);
        expect(USUAL_LAST_HOUR).toBe(18);
        expect(lastHour({ forecast_hours: hours(84) })).toBe(84);
        expect(lengthNote({ forecast_hours: hours(84) })).toBe(', to 84 h');
        expect(lengthNote({ forecast_hours: hours(18) })).toBe('');
        // The newest run named by /api/latest carries no hours: no note, not a guess.
        expect(lastHour({ filename: RRFS })).toBeNull();
        expect(lengthNote({ filename: RRFS })).toBe('');
        expect(lengthNote({ forecast_hours: ['84', null, 12] })).toBe('');
        expect(lengthNote(null)).toBe('');
    });
});
