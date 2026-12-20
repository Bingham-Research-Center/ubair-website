// The LLM forecast's day notes on the Clyfar page's all-runs grid: the contract a producer
// meets (each test is a rule), when the page may show them, and how it numbers and draws them.

import fs from 'fs';
import { drawGrid, gridLayout, possibilityText } from '../clyfarGrid.js';
import { CATEGORIES, GRID_ROWS } from '../clyfarModel.js';
import { drawNotes, gridNotes, noteLine, noteSentence } from '../clyfarNotes.js';
import { DAY_NOTES, placementDayNotes, validateLlmForecast } from '../llmForecast.js';
import { LLM_DISCLAIMER, LLM_LABEL, latestLlmFiles } from '../llmText.js';

const read = (file) => fs.readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8');

const RUN = '2026-12-17T18:00:00Z';
const NOTES = [
    { date: '2026-12-24', level: 'moderate', note: 'Several runs build moderate ozone by Christmas Eve under a strengthening inversion.' },
    { date: '2026-12-23', level: 'elevated', note: 'The first day any run finds elevated ozone possible.' },
];
const ffion = (extra = {}) => ({
    schema: 'llm_forecast/1',
    persona: 'ffion',
    issued: '2026-12-18T01:10:00Z',
    valid_until: '2026-12-18T13:10:00Z',
    describes: { gefs: '2026-12-17T18:00Z', clyfar: '2026-12-17T18:00Z' },
    generator: { prompt_version: 'test', model: 'test' },
    placements: { 'clyfar.summary': { public: 'Ozone stays at background through the week, with a rise possible around Christmas.' } },
    sources: ['Clyfar 18Z run'],
    day_notes: { 'clyfar.summary': NOTES },
    ...extra,
});
const errorsOf = (doc) => validateLlmForecast(doc).errors;

describe('the contract: what the upload refuses', () => {
    test('a file with day notes that keep the rules is stored; one without them is as before', () => {
        expect(validateLlmForecast(ffion())).toEqual({ ok: true, errors: [] });
        const { day_notes: _, ...without } = ffion();
        expect(validateLlmForecast(without).ok).toBe(true);
    });

    test('only the Clyfar summary takes them, and only from Ffion', () => {
        expect(errorsOf(ffion({ day_notes: { 'home.summary': NOTES } }))[0]).toMatch(/that placement takes none/);
        expect(errorsOf(ffion({ day_notes: {} }))[0]).toMatch(/at least one placement/);
        const rhiannon = ffion({ persona: 'rhiannon', placements: { 'aviation.summary': { expert: 'Light winds.' } } });
        expect(errorsOf(rhiannon).join(' ')).toMatch(/written by ffion, not rhiannon/);
    });

    test('one to three notes, about the run the file names', () => {
        const four = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'].map((date) => ({ date, level: 'moderate', note: 'A note.' }));
        expect(errorsOf(ffion({ day_notes: { 'clyfar.summary': four } }))[0]).toMatch(/1 to 3 notes/);
        expect(errorsOf(ffion({ day_notes: { 'clyfar.summary': [] } }))[0]).toMatch(/1 to 3 notes/);
        expect(errorsOf(ffion({ describes: { gefs: '2026-12-17T18:00Z' } })).join(' ')).toMatch(/need "describes.clyfar"/);
    });

    test('each date is a real day of the run, and no day and level is marked twice', () => {
        const one = (date, level = 'elevated') => ffion({ day_notes: { 'clyfar.summary': [{ date, level, note: 'A note.' }] } });
        expect(validateLlmForecast(one('2026-12-16')).ok).toBe(true); // the day before, in Mountain time
        expect(validateLlmForecast(one('2027-01-02')).ok).toBe(true); // 16 days on
        expect(errorsOf(one('2026-12-15'))[0]).toMatch(/one of the run's days, 2026-12-16 to 2027-01-02/);
        expect(errorsOf(one('2027-01-03'))[0]).toMatch(/one of the run's days/);
        expect(errorsOf(one('2026-02-30'))[0]).toMatch(/must be a day such as/);
        expect(errorsOf(one('23 Dec'))[0]).toMatch(/must be a day such as/);
        expect(errorsOf(one('2026-12-23', 'high'))[0]).toMatch(/"level" must be one of: background, moderate, elevated, extreme/);
        const twice = ffion({ day_notes: { 'clyfar.summary': [NOTES[1], { ...NOTES[1], note: 'Again.' }] } });
        expect(errorsOf(twice)[0]).toMatch(/already marked/);
    });

    test('a note is one short line of plain text that never calls a possibility a chance', () => {
        const with_ = (note) => ffion({ day_notes: { 'clyfar.summary': [{ date: '2026-12-23', level: 'elevated', note }] } });
        expect(errorsOf(with_(Array(26).fill('word').join(' ')))[0]).toMatch(/26 words; the limit is 25/);
        expect(errorsOf(with_('Two\nlines.'))[0]).toMatch(/one line of plain text/);
        expect(errorsOf(with_(''))[0]).toMatch(/non-empty string/);
        for (const word of ['A 40% chance of elevated ozone.', 'Elevated ozone is likely.', 'High probability of a spike.', 'Ten percent of runs.']) {
            expect(errorsOf(with_(word))[0]).toMatch(/must not call a possibility a probability/);
        }
        const extra = ffion({ day_notes: { 'clyfar.summary': [{ ...NOTES[1], colour: 'red' }] } });
        expect(errorsOf(extra)[0]).toMatch(/fields the contract does not know: colour/);
    });

    test('the levels are Clyfar\'s four, and the manifest says what the module says', () => {
        expect([...DAY_NOTES['clyfar.summary'].levels]).toEqual([...CATEGORIES]);
        const manifest = JSON.parse(read('DATA_MANIFEST.json'));
        const schema = manifest.dataTypes.llm_forecasts.schema.properties.day_notes;
        expect(Object.keys(schema.properties)).toEqual(Object.keys(DAY_NOTES));
        const notes = schema.properties['clyfar.summary'];
        expect(notes.maxItems).toBe(DAY_NOTES['clyfar.summary'].max);
        expect(notes.items.properties.level.enum).toEqual([...DAY_NOTES['clyfar.summary'].levels]);
        expect(notes.items.required).toEqual(['date', 'level', 'note']);
    });
});

describe('when the page may show them', () => {
    const NOW = Date.parse('2026-12-18T03:00:00Z');
    const shown = (doc, run = RUN, now = NOW) => placementDayNotes('clyfar.summary', { ffion: doc, rhiannon: null }, { now, chartClyfar: run });

    test('beside the very run they describe, while the text may be shown', () => {
        expect(shown(ffion())).toEqual(NOTES);
        expect(shown(ffion(), '2026-12-18T00:00:00Z')).toEqual([]);   // another run on the page
        expect(shown(ffion(), null)).toEqual([]);                     // no run on the page
        expect(shown(ffion(), RUN, Date.parse('2026-12-18T14:00:00Z'))).toEqual([]); // past valid_until
        expect(shown(null)).toEqual([]);
        expect(shown(ffion({ day_notes: undefined }))).toEqual([]);
    });

    test('a file a box stored before it checked day notes shows none if any note breaks the rules', () => {
        expect(shown(ffion({ day_notes: { 'clyfar.summary': [NOTES[0], { ...NOTES[1], note: 'Elevated ozone is likely.' }] } }))).toEqual([]);
    });
});

describe('numbering and words', () => {
    const DATES = ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];

    test('numbered in date order, then from the highest level; a day not drawn takes no number', () => {
        const notes = [...NOTES, { date: '2026-12-23', level: 'moderate', note: 'Moderate too.' }, { date: '2026-12-17', level: 'moderate', note: 'Gone by.' }];
        expect(gridNotes(notes, DATES).map(({ number, date, level, column, row }) => [number, date, level, column, row])).toEqual([
            [1, '2026-12-23', 'elevated', 5, GRID_ROWS.indexOf('elevated')],
            [2, '2026-12-23', 'moderate', 5, GRID_ROWS.indexOf('moderate')],
            [3, '2026-12-24', 'moderate', 6, GRID_ROWS.indexOf('moderate')],
        ]);
        expect(gridNotes(null, DATES)).toEqual([]);
    });

    test('the list and the pointer\'s sentence', () => {
        const entries = gridNotes(NOTES, DATES);
        expect(noteLine(entries[0])).toBe('(1) Wed 23 Dec, elevated: The first day any run finds elevated ozone possible.');
        expect(noteSentence(entries, 5)).toBe(' LLM forecast: (1) The first day any run finds elevated ozone possible.');
        expect(noteSentence(entries, 0)).toBe('');
    });
});

describe('drawing', () => {
    // A stand-in for the few DOM calls drawNotes makes.
    const node = (tag) => ({
        tag,
        attributes: {},
        children: [],
        setAttribute(name, value) { this.attributes[name] = value; },
        getAttribute(name) { return this.attributes[name] ?? null; },
        append(...nodes) { this.children.push(...nodes); },
        replaceChildren(...nodes) { this.children = nodes; },
        addEventListener() {},
        get firstElementChild() { return this.children[0]; },
    });
    beforeAll(() => { globalThis.document = { createElementNS: (namespace, tag) => node(tag) }; });
    afterAll(() => { delete globalThis.document; });

    test('frames each noted cell inside its edges, with its number in a tab at the corner', () => {
        const box = node('div');
        box.append(node('svg'));
        const entries = gridNotes(NOTES, ['2026-12-23', '2026-12-24']);
        drawNotes(box, 800, 2, entries);
        const drawn = box.firstElementChild.children;
        const frames = drawn.filter((child) => child.attributes.class === 'clyfar-note-frame');
        const numbers = drawn.filter((child) => child.attributes.class === 'clyfar-note-number');
        expect(frames).toHaveLength(2);
        expect(numbers.map((child) => child.children[0])).toEqual(['1', '2']);
        const { left, right, top, rowHeight } = gridLayout(800, GRID_ROWS.length);
        const columnWidth = (right - left) / 2;
        expect(Number(frames[0].attributes.x)).toBeCloseTo(left + 1.5, 1);
        expect(Number(frames[0].attributes.y)).toBeCloseTo(top + GRID_ROWS.indexOf('elevated') * rowHeight + 1.5, 1);
        expect(Number(frames[1].attributes.x)).toBeCloseTo(left + columnWidth + 1.5, 1);
        expect(Number(frames[0].attributes.width)).toBeCloseTo(columnWidth - 3, 1);
    });

    test('a value printed in a noted cell moves under the tab, inside the frame', () => {
        // 800 px: 32 px rows; 500 px: the narrow layout's 26 px rows. Both leave columns wide enough to print.
        for (const width of [800, 500]) {
            const box = node('div');
            const dates = ['2026-12-23', '2026-12-24'];
            drawGrid({
                box, width, dates, ariaLabel: 'a test grid', numberText: possibilityText, inkOnDark: () => false,
                rows: GRID_ROWS.map((level) => ({ label: level, className: `clyfar-cell-${level}`, values: [0.38, 0.07] })),
            });
            const printed = (row, column) => box.firstElementChild.children.find((child) => child.attributes['data-cell'] === `${row}:${column}`);
            const untouched = Number(printed(GRID_ROWS.indexOf('moderate'), 0).attributes.y);
            drawNotes(box, width, dates.length, gridNotes(NOTES, dates));
            const drawn = box.firstElementChild.children;
            const frame = drawn.find((child) => child.attributes.class === 'clyfar-note-frame');
            const tab = drawn.find((child) => child.attributes.class === 'clyfar-note-tab');
            const y = Number(printed(GRID_ROWS.indexOf('elevated'), 0).attributes.y);
            // A digit stands about 7 px tall at the cell's 0.7rem: half of it either side of y.
            expect(y - 3.5).toBeGreaterThanOrEqual(Number(tab.attributes.y) + Number(tab.attributes.height));
            expect(y + 3.5).toBeLessThanOrEqual(Number(frame.attributes.y) + Number(frame.attributes.height) - 1.5);
            // A cell with no note keeps its number in the middle.
            expect(Number(printed(GRID_ROWS.indexOf('moderate'), 0).attributes.y)).toBe(untouched);
        }
    });

    test('draws nothing with no notes or no grid', () => {
        const box = node('div');
        box.append(node('svg'));
        drawNotes(box, 800, 2, []);
        expect(box.firstElementChild.children).toEqual([]);
        expect(() => drawNotes(node('div'), 800, 2, gridNotes(NOTES, ['2026-12-23']))).not.toThrow();
    });
});

describe('the page', () => {
    const page = read('views/forecast_air_quality.html');
    const script = read('public/js/forecast_air_quality.js');
    const notes = read('public/js/clyfarNotes.js');

    test('the list is hidden until there are notes, and labelled as LLM text with its disclaimer', () => {
        expect(page).toMatch(/<div class="clyfar-notes" id="clyfar-notes" hidden>/);
        expect(page).toContain(`<p class="clyfar-notes-title">${LLM_LABEL}: `);
        expect(page).toContain(`<p class="llm-disclaimer">${LLM_DISCLAIMER}</p>`);
    });

    test('takes the files llmText.js already asked for: no request of its own', () => {
        expect(read('public/js/llmText.js')).toMatch(/new CustomEvent\('llmfiles', \{ detail: \{ files \} \}\)/);
        expect(script).toMatch(/addEventListener\('llmfiles'/);
        expect(script + notes).not.toMatch(/llm-forecasts\/latest/);
    });

    test('also takes an answer that came before it listened (llmText.js runs first)', () => {
        expect(latestLlmFiles()).toBeNull();
        expect(read('public/js/llmText.js')).toMatch(/files = await loadLlmFiles\(\);\n\s+latestFiles = files;/);
        const listen = script.indexOf("addEventListener('llmfiles'");
        expect(script.indexOf('llmFiles = latestLlmFiles()', listen)).toBeGreaterThan(listen);
    });

    test('never calls a possibility a probability or a chance, and puts the notes in as text', () => {
        expect(notes.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')).not.toMatch(/probab|likel|\bchance/i);
        expect(script + notes).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write/);
    });
});
