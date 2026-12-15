import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import {
    DAY_BLOCKS,
    MAX_OUTLOOK_BYTES,
    OUTLOOK_KINDS,
    VALID_CONFIDENCE,
    VALID_RISK,
    buildOutlookDraft,
    draftFilename,
    issuedLine,
    mountainNowParts,
    outlookFilename,
    outlookKind,
    outlookRisk,
    validateOutlook,
} from '../outlookTemplate.js';

// The ozone outlook's template and its check. The upload route refuses any outlook these
// checks refuse, and scripts/new-outlook.cjs runs the same ones before an outlook is sent, so
// each test here is also a rule the forecaster's file has to meet.

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, '..', '..', '..');
const sample = (name) => fs.readFileSync(path.join(repoRoot, 'public', 'api', 'static', 'outlooks', name), 'utf8');

const PARTS = { year: 2026, month: 3, day: 6, hour: 13, minute: 0 };
const FILE = 'outlook_20260306_1300.md';
const NOW = Date.parse('2026-03-06T20:05:00Z'); // 1.05pm Mountain time that day

/** The draft with every placeholder filled in, as a forecaster would leave it. */
function filled({ risks = ['NO', 'LOW', 'SOME'], confidences = ['HIGH', 'MEDIUM', 'LOW'], parts = PARTS, kind } = {}) {
    let riskIndex = 0;
    let confidenceIndex = 0;
    return buildOutlookDraft(parts, kind ? { kind } : undefined)
        .replace('[SUMMARY]', 'quiet for now')
        .replace(/\[NO\/LOW\/SOME\/MODERATE\/HIGH\]/g, () => risks[riskIndex++])
        .replace(/\[LOW\/MEDIUM\/HIGH\]/g, () => confidences[confidenceIndex++])
        .replace(/\[DISCUSSION\]/g, 'Snow is thin and the air is mixing well.')
        .replace('[EXTENDED DISCUSSION]', 'Nothing more to add.')
        .replace('[NAMES]', 'Lawson (meteo) and Lyman (chem)');
}

describe('mountainNowParts', () => {
    test('is the Mountain wall clock, whatever zone the machine keeps', () => {
        // 01:47 UTC on 1 December is 6.47pm on 30 November in Vernal.
        expect(mountainNowParts(new Date('2026-12-01T01:47:00Z')))
            .toEqual({ year: 2026, month: 11, day: 30, hour: 18, minute: 47 });
        // Daylight saving: 18:30 UTC in July is 12.30pm MDT.
        expect(mountainNowParts(new Date('2026-07-04T18:30:00Z')))
            .toEqual({ year: 2026, month: 7, day: 4, hour: 12, minute: 30 });
        // Midnight is hour 0, not 24.
        expect(mountainNowParts(new Date('2026-12-01T07:00:00Z')).hour).toBe(0);
    });
});

describe('buildOutlookDraft', () => {
    test('dates the three windows from the issue day and names the files to match', () => {
        const draft = buildOutlookDraft(PARTS);
        expect(draft).toContain('Issued: 1.00pm Mountain Time, 6 March 2026\n');
        expect(draft).toContain('### Day 1–5 (Fri 6 Mar -- Tue 10 Mar):');
        expect(draft).toContain('### Day 6–10 (Wed 11 Mar -- Sun 15 Mar):');
        expect(draft).toContain('### Day 11–15 (Mon 16 Mar -- Fri 20 Mar):');
        expect(draftFilename(PARTS)).toBe('draft_20260306_1300.md');
        expect(outlookFilename(PARTS)).toBe(FILE);
    });

    test('rolls over a month and a year', () => {
        const draft = buildOutlookDraft({ year: 2026, month: 12, day: 28, hour: 9, minute: 5 });
        expect(draft).toContain('Issued: 9.05am Mountain Time, 28 December 2026');
        expect(draft).toContain('### Day 1–5 (Mon 28 Dec -- Fri 1 Jan):');
        expect(draft).toContain('### Day 11–15 (Thu 7 Jan -- Mon 11 Jan):');
    });

    test('writes midnight and noon as 12', () => {
        expect(issuedLine({ ...PARTS, hour: 0, minute: 7 })).toBe('12.07am Mountain Time, 6 March 2026');
        expect(issuedLine({ ...PARTS, hour: 12 })).toBe('12.00pm Mountain Time, 6 March 2026');
    });

    test('refuses a date that does not exist', () => {
        expect(() => buildOutlookDraft({ ...PARTS, month: 2, day: 30 })).toThrow();
        expect(() => buildOutlookDraft({ ...PARTS, hour: 24 })).toThrow();
    });

    test('a fresh draft fails only for its placeholders, each named once', () => {
        const { ok, errors } = validateOutlook(buildOutlookDraft(PARTS), { filename: FILE, now: NOW });
        expect(ok).toBe(false);
        expect(errors).toEqual([
            'Unfilled placeholder: [SUMMARY]',
            'Unfilled placeholder: [NO/LOW/SOME/MODERATE/HIGH]',
            'Unfilled placeholder: [LOW/MEDIUM/HIGH]',
            'Unfilled placeholder: [DISCUSSION]',
            'Unfilled placeholder: [EXTENDED DISCUSSION]',
            'Unfilled placeholder: [NAMES]',
        ]);
    });

    test('once filled in, it passes with nothing to say', () => {
        expect(validateOutlook(filled(), { filename: FILE, now: NOW })).toEqual({ ok: true, errors: [], warnings: [] });
    });

    test('every risk and confidence word the template offers is accepted', () => {
        for (const risk of VALID_RISK) {
            for (const confidence of VALID_CONFIDENCE) {
                const markdown = filled({
                    risks: Array(3).fill(risk.split(' ')[0]),
                    confidences: Array(3).fill(confidence.split(' ')[0]),
                });
                expect(validateOutlook(markdown).errors).toEqual([]);
            }
        }
    });
});

describe('validateOutlook', () => {
    const errorsOf = (markdown, options = { filename: FILE, now: NOW }) => validateOutlook(markdown, options).errors;

    test('the tracked samples: the one written to the template passes', () => {
        expect(validateOutlook(sample('outlook_20241230_1430.md'), { filename: 'outlook_20241230_1430.md', now: NOW }).ok).toBe(true);
    });

    test('the tracked samples: the two whose text says 2025 under a 2024 name are caught', () => {
        const feb = errorsOf(sample('outlook_20240205_1115.md'), { filename: 'outlook_20240205_1115.md', now: NOW });
        expect(feb).toEqual([
            'The "Issued:" line says 11.15am Mountain Time, 5 February 2025, but the filename says 11.15am Mountain Time, 5 February 2024',
        ]);
        const mar = errorsOf(sample('outlook_20240315_0930.md'), { filename: 'outlook_20240315_0930.md', now: NOW });
        expect(mar).toHaveLength(2);
        expect(mar[1]).toMatch(/^Day 11–15: no confidence line\./);
        // Without a name to compare, only the missing confidence line is left.
        expect(errorsOf(sample('outlook_20240315_0930.md'), {})).toHaveLength(1);
    });

    test('a link is not a placeholder, and capitals in brackets with no link are', () => {
        expect(errorsOf(filled().replace('Nothing more to add.', 'See [NWS](https://www.weather.gov/slc/).'))).toEqual([]);
        expect(errorsOf(filled().replace('Nothing more to add.', 'See [NWS] for more.'))).toEqual(['Unfilled placeholder: [NWS]']);
    });

    test('raw HTML is refused; autolinks and a less-than sign are not HTML', () => {
        expect(errorsOf(filled().replace('Nothing more to add.', '<b>Bold</b> claim.'))[0]).toMatch(/^Raw HTML is not allowed \(found "<b>"\)/);
        expect(errorsOf(filled().replace('Nothing more to add.', '<script src="x.js"></script>'))[0]).toMatch(/^Raw HTML/);
        expect(errorsOf(filled().replace('Nothing more to add.', 'hidden <!-- note -->'))[0]).toMatch(/^Raw HTML/);
        expect(errorsOf(filled().replace('Nothing more to add.',
            'Ozone stays < 50 ppb and > 30 ppb; see <https://www.basinwx.com>, <mailto:someone@example.org> or <someone@example.org>.'))).toEqual([]);
    });

    test('raw HTML cannot hide behind a quoted bracket, an unclosed tag or a made-up link', () => {
        const withText = (text) => errorsOf(filled().replace('Nothing more to add.', text));
        // A "<" inside an attribute hid the whole tag from a pattern that looked for the closing ">".
        expect(withText('<img src=x onerror=alert(1) alt="<">')).toEqual([
            'Raw HTML is not allowed (found "<img src=x onerror=alert(1) alt="<">"): write Markdown, and put a space after a "<" that means "less than"',
        ]);
        expect(withText('<img src=x alt=">" onerror=alert(1)>')[0]).toMatch(/^Raw HTML/);
        // Never closed: a browser closes it with whatever follows.
        expect(withText('x\n\n<div\nonmouseover=alert(1)\n')[0]).toMatch(/^Raw HTML is not allowed \(found "<div"\)/);
        for (const html of ['</div>', '<!DOCTYPE html>', '<?php x ?>', '<![CDATA[x]]>', '<svg/onload=alert(1)>',
            '<a href="https://example.org">x</a>', '<https://example.org onmouseover=alert(1)>', '<javascript:alert(1)>']) {
            expect(withText(html)[0]).toMatch(/^Raw HTML/);
        }
        // One message, however many tags.
        expect(withText('<b>one</b> and <i>two</i>')).toHaveLength(1);
    });

    test('a code fence is refused: the pages would show the outlook as code', () => {
        const fenced = `\`\`\`\n${filled()}\n\`\`\``;
        expect(errorsOf(fenced)).toEqual([
            'A code fence (``` or ~~~) is not allowed: the pages would show everything inside it as code',
        ]);
        expect(errorsOf(filled().replace('Nothing more to add.', '~~~text\nNothing more to add.\n~~~'))[0]).toMatch(/^A code fence/);
        // Backticks in a sentence are not a fence.
        expect(errorsOf(filled().replace('Nothing more to add.', 'See the `ozone` layer, or ``` in a sentence.'))).toEqual([]);
    });

    test('a very long line cannot stall the check', () => {
        // The upload route runs this check while every other request waits. A pattern that
        // retried a long run of spaces took 4 s on 40 KB; each of these is 400 KB.
        const n = 400 * 1024;
        const cases = [
            filled().replace('Snow is thin', `Snow${' '.repeat(n)}is thin`),
            filled().replace('Snow is thin', `Snow ${'*'.repeat(n)} is thin`),
            filled().replace('Snow is thin', `Snow${'.'.repeat(n)}is thin`),
            filled().replace('Snow is thin', `no${' '.repeat(n)}risc`),
            filled().replace('Issued: 1.00pm', `Issued:${' '.repeat(n)}1.00pm`),
            filled().replace('Issued: 1.00pm Mountain Time', `Issued:${' '.repeat(n)}`),
            filled().replace('### Day 6', `### Day${' '.repeat(n)}7`),
            filled().replace('Nothing more to add.', '<https://example.org/a> '.repeat(n / 24)),
            filled().replace('Nothing more to add.', '< '.repeat(n / 2)),
            filled().replace('Nothing more to add.', '[A'.repeat(n / 2)),
            filled().replace('Nothing more to add.', '`'.repeat(n)),
            // Headings by the thousand, real ones and ones with no space after the marks.
            filled() + '###Day 1-5\n'.repeat(n / 11),
            filled() + '### Day 1-5\n'.repeat(n / 12),
            filled() + '#\n'.repeat(n / 2),
        ];
        const started = Date.now();
        for (const markdown of cases) validateOutlook(markdown, { filename: FILE, now: NOW });
        expect(Date.now() - started).toBeLessThan(2000);
    });

    test('an empty file, a binary one and an oversized one are refused', () => {
        expect(errorsOf('')).toEqual(['The outlook is empty']);
        expect(errorsOf(undefined)).toEqual(['The outlook is empty']);
        expect(errorsOf(`${filled()}�`)[0]).toMatch(/not valid UTF-8/);
        expect(errorsOf(filled() + 'x'.repeat(MAX_OUTLOOK_BYTES))).toEqual(['The outlook is larger than 500 KB']);
    });

    test('the Issued line must be there, and agree with the filename', () => {
        const noIssued = filled().replace(/^Issued:.*\n/m, '');
        expect(errorsOf(noIssued)[0]).toMatch(/^Missing or malformed "Issued:" line/);

        expect(errorsOf(filled(), { filename: 'outlook_20260306_1400.md', now: NOW })).toEqual([
            'The "Issued:" line says 1.00pm Mountain Time, 6 March 2026, but the filename says 2.00pm Mountain Time, 6 March 2026',
        ]);
        // Last season's outlooks abbreviate the month; that is the same date.
        const short = filled().replace('6 March 2026', '6 Mar 2026');
        expect(errorsOf(short)).toEqual([]);
        // A form the check cannot read is a warning, never a refusal.
        const loose = filled().replace('Issued: 1.00pm Mountain Time, 6 March 2026', 'Issued: early afternoon Mountain Time, Friday');
        expect(validateOutlook(loose, { filename: FILE, now: NOW })).toEqual({
            ok: true, errors: [], warnings: ['The "Issued:" line is not in the usual form, so it was not compared with the filename'],
        });
    });

    test('the filename must be an outlook\'s, a real time, and not far in the future', () => {
        for (const name of ['draft_20260306_1300.md', 'outlook_20260306_1300.txt', 'outlook_2026036_1300.md', 'outlook.md', '']) {
            expect(errorsOf(filled(), { filename: name, now: NOW })[0]).toMatch(/^The filename must be outlook_YYYYMMDD_HHMM\.md/);
        }
        expect(errorsOf(filled(), { filename: 'outlook_20260230_1300.md', now: NOW })[0]).toMatch(/^The filename must be/);
        expect(errorsOf(filled(), { filename: 'outlook_20260306_2460.md', now: NOW })[0]).toMatch(/^The filename must be/);

        // Stamped for 1pm and sent that morning: fine. Stamped for next year: a typo.
        expect(errorsOf(filled(), { filename: FILE, now: Date.parse('2026-03-06T15:00:00Z') })).toEqual([]);
        const nextYear = { ...PARTS, year: 2027 };
        expect(errorsOf(filled({ parts: nextYear }), { filename: outlookFilename(nextYear), now: NOW }))
            .toEqual(['The filename is stamped more than a day ahead (1.00pm Mountain Time, 6 March 2027)']);
        // With no clock given, the future is not judged.
        expect(errorsOf(filled({ parts: nextYear }), { filename: outlookFilename(nextYear) })).toEqual([]);
    });

    test('each window needs its heading, once', () => {
        const noSecond = filled().replace(/^### Day 6–10.*$/m, 'Days six to ten');
        expect(errorsOf(noSecond)).toContain('Day 6–10: no "### Day 6–10 (...)" heading');
        const twice = filled().replace('### Extended discussion', '### Day 1–5 (again):');
        expect(errorsOf(twice)).toContain('Day 1–5: 2 headings; an outlook has one');
        // A hyphen in place of the en dash is read the same way, as the ozone tile reads it.
        expect(errorsOf(filled().replace(/Day (\d+)–(\d+)/g, 'Day $1-$2'))).toEqual([]);
        // "###Day" with no space is not a heading in Markdown: the page would show it as text.
        expect(errorsOf(filled().replace('### Day 6–10', '###Day 6–10'))).toContain('Day 6–10: no "### Day 6–10 (...)" heading');
    });

    test('each window needs exactly one risk line and one confidence line, as written', () => {
        const lower = filled().replace('NO RISK OF ELEVATED OZONE', 'No risk of elevated ozone.');
        expect(errorsOf(lower)).toEqual([
            `Day 1–5: "No risk of elevated ozone." is not a risk line. Write one of: ${VALID_RISK.join(' | ')}`,
        ]);
        const medium = filled().replace('SOME RISK OF ELEVATED OZONE', 'MEDIUM RISK OF ELEVATED OZONE');
        expect(errorsOf(medium)[0]).toMatch(/^Day 11–15: "MEDIUM RISK OF ELEVATED OZONE" is not a risk line/);
        const none = filled().replace('LOW RISK OF ELEVATED OZONE\n', '');
        expect(errorsOf(none)[0]).toMatch(/^Day 6–10: no risk line\./);
        const two = filled().replace('LOW RISK OF ELEVATED OZONE', 'LOW RISK OF ELEVATED OZONE\nHIGH RISK OF ELEVATED OZONE');
        expect(errorsOf(two)).toEqual(['Day 6–10: 2 risk lines; a window has one']);

        const lowerConfidence = filled().replace('MEDIUM CONFIDENCE', '**Medium confidence.**');
        expect(errorsOf(lowerConfidence)[0]).toMatch(/^Day 6–10: "\*\*Medium confidence\.\*\*" is not a confidence line/);
        const vague = filled().replace('MEDIUM CONFIDENCE', 'FAIRLY HIGH CONFIDENCE');
        expect(errorsOf(vague)[0]).toMatch(/^Day 6–10: "FAIRLY HIGH CONFIDENCE" is not a confidence line/);
        const noConfidence = filled().replace('HIGH CONFIDENCE\n', '');
        expect(errorsOf(noConfidence)[0]).toMatch(/^Day 1–5: no confidence line\./);
        const twoConfidence = filled().replace('HIGH CONFIDENCE', 'HIGH CONFIDENCE\n\nLOW CONFIDENCE');
        expect(errorsOf(twoConfidence)).toEqual(['Day 1–5: 2 confidence lines; a window has one']);
    });

    test('a sentence that mentions the risk is prose, not a broken risk line', () => {
        const prose = filled().replace('Snow is thin and the air is mixing well.',
            'Snow is thin, so we see little risk of elevated ozone before the weekend, with confidence growing as the models converge.');
        expect(errorsOf(prose)).toEqual([]);
    });

    test('a short sentence about the risk or the confidence is prose too', () => {
        // Both were once refused as broken labels, for being short.
        for (const sentence of ['There is no risk of elevated ozone.', 'We have high confidence.',
            'We see little risk of elevated ozone.', 'That gives us fairly high confidence.']) {
            expect(errorsOf(filled().replace(/Snow is thin and the air is mixing well\./g, sentence))).toEqual([]);
        }
        // Prose does not stand in for the label: with no label, the window still has none.
        const onlyProse = filled()
            .replace('NO RISK OF ELEVATED OZONE', 'There is no risk of elevated ozone.')
            .replace('HIGH CONFIDENCE', 'We have high confidence.');
        expect(errorsOf(onlyProse)).toEqual([
            expect.stringMatching(/^Day 1–5: no risk line\./),
            expect.stringMatching(/^Day 1–5: no confidence line\./),
        ]);
    });

    test('a line that only declares a risk or a confidence is a label, and must be written as one', () => {
        const riskAs = (line) => errorsOf(filled().replace('NO RISK OF ELEVATED OZONE', line));
        for (const line of ['**NO RISK OF ELEVATED OZONE**', 'NO RISK OF ELEVATED OZONE.', 'Risk of elevated ozone',
            'VERY HIGH RISK OF ELEVATED OZONE', 'RISK OF ELEVATED OZONE: LOW', '- Low risk of elevated ozone']) {
            expect(riskAs(line)).toEqual([expect.stringContaining('is not a risk line')]);
        }
        const confidenceAs = (line) => errorsOf(filled().replace('HIGH CONFIDENCE', line));
        for (const line of ['*HIGH CONFIDENCE*', 'High confidence', 'Confidence:', 'VERY HIGH CONFIDENCE']) {
            expect(confidenceAs(line)).toEqual([expect.stringContaining('is not a confidence line')]);
        }
    });

    test('the risk line must be the one the ozone tile reads', () => {
        // The tile takes the first "<word> RISK" under the heading; prose above the line would win.
        const buried = filled().replace('### Day 1–5 (Fri 6 Mar -- Tue 10 Mar):\nNO RISK OF ELEVATED OZONE',
            '### Day 1–5 (Fri 6 Mar -- Tue 10 Mar):\nSome models show a high risk late on.\n\nNO RISK OF ELEVATED OZONE');
        expect(errorsOf(buried)).toEqual([
            'Day 1–5: put the risk line directly under the heading; the text before it already says "HIGH risk"',
        ]);
        for (const [from, to] of DAY_BLOCKS) {
            expect(outlookRisk(filled(), from, to)).toBe({ 1: 'NO', 6: 'LOW', 11: 'SOME' }[from]);
        }
    });

    test('a missing Forecasters line is a warning', () => {
        const anonymous = filled().replace(/^#### Forecasters:.*\n/m, '');
        expect(validateOutlook(anonymous, { filename: FILE, now: NOW })).toEqual({ ok: true, errors: [], warnings: ['No "Forecasters:" line'] });
    });

    test('every problem is reported at once', () => {
        const bad = filled()
            .replace('Nothing more to add.', '[EXTENDED DISCUSSION] <i>later</i>')
            .replace('HIGH CONFIDENCE\n', '');
        expect(errorsOf(bad, { filename: 'outlook_20260307_1300.md', now: NOW })).toHaveLength(4);
    });
});

describe('the two kinds: Official Outlook and Interim Update', () => {
    test('a draft is an Official Outlook unless asked for an Interim Update', () => {
        expect(buildOutlookDraft(PARTS).split('\n')[0]).toBe(`## Uintah Basin Winter Ozone: **${OUTLOOK_KINDS.official}**`);
        expect(buildOutlookDraft(PARTS, { kind: 'interim' }).split('\n')[0]).toBe('## Uintah Basin Winter Ozone: **Interim Update**');
        expect(() => buildOutlookDraft(PARTS, { kind: 'special' })).toThrow();
    });

    test('an Interim Update meets the same template, and passes the same check', () => {
        expect(validateOutlook(filled({ kind: 'interim' }), { filename: FILE, now: NOW })).toEqual({ ok: true, errors: [], warnings: [] });
    });

    test('outlookKind reads the title only, in any case', () => {
        expect(outlookKind(filled())).toBe('official');
        expect(outlookKind(filled({ kind: 'interim' }))).toBe('interim');
        expect(outlookKind(filled().replace('**Official Outlook**', '**interim update**'))).toBe('interim');
        // A discussion that mentions one is not one.
        expect(outlookKind(filled().replace('Nothing more to add.', 'An Interim Update may follow on Friday.'))).toBe('official');
        expect(outlookKind('')).toBe('official');
        expect(outlookKind(undefined)).toBe('official');
    });

    test('outlooks written before the two kinds existed read as official', () => {
        for (const name of ['outlook_20240205_1115.md', 'outlook_20240315_0930.md', 'outlook_20241230_1430.md']) {
            expect(outlookKind(sample(name))).toBe('official');
        }
    });
});

describe('scripts/new-outlook.cjs', () => {
    const script = path.join(repoRoot, 'scripts', 'new-outlook.cjs');
    // A UTC machine, as both boxes are: the draft must still be stamped in Mountain time.
    const run = (...args) => spawnSync(process.execPath, [script, ...args], {
        encoding: 'utf8', env: { ...process.env, TZ: 'UTC', NODE_OPTIONS: '' },
    });
    let dir;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'new-outlook-'));
    });
    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    test('drafts in Mountain time, fails a check with exit code 1, and names a good draft ready to send', () => {
        const before = draftFilename(mountainNowParts());
        const made = run('--out', dir);
        expect(made.status).toBe(0);
        const [draft] = fs.readdirSync(dir);
        // The minute may turn over while the script runs.
        expect([before, draftFilename(mountainNowParts())]).toContain(draft);

        // An unfilled draft: --validate and --publish both say no, and nothing is renamed.
        expect(run('--validate', path.join(dir, draft)).status).toBe(1);
        const refused = run('--publish', path.join(dir, draft));
        expect(refused.status).toBe(1);
        expect(fs.readdirSync(dir)).toEqual([draft]);

        const [, y, mo, d, h, mi] = /^draft_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})\.md$/.exec(draft).map(Number);
        const parts = { year: y, month: mo, day: d, hour: h, minute: mi };
        fs.writeFileSync(path.join(dir, draft), filled({ parts }));
        expect(run('--validate', path.join(dir, draft)).status).toBe(0);
        const ready = run('--publish', path.join(dir, draft));
        expect(ready.status).toBe(0);
        expect(fs.readdirSync(dir)).toEqual([outlookFilename(parts)]);
        expect(ready.stdout).toContain(`python -m brc_tools.download.push_outlook ${path.join(dir, outlookFilename(parts))}`);
    });

    test('--interim drafts an Interim Update, and --validate names the kind', () => {
        const made = run('20260306', '1300', '--out', dir, '--interim');
        expect(made.status).toBe(0);
        expect(made.stdout).toContain('(Interim Update)');
        const draftPath = path.join(dir, 'draft_20260306_1300.md');
        expect(outlookKind(fs.readFileSync(draftPath, 'utf8'))).toBe('interim');
        fs.writeFileSync(draftPath, filled({ kind: 'interim' }));
        const checked = run('--validate', draftPath);
        expect(checked.status).toBe(0);
        expect(checked.stdout).toContain('Interim Update: website only, never emailed');
        fs.writeFileSync(draftPath, filled());
        expect(run('--validate', draftPath).stdout).toContain('Official Outlook: emailed when the outlook mailer is on');
    });

        test('a path with a space or a quote is printed so that a shell reads it as one file', () => {
        const spaced = path.join(dir, "John's outlooks");
        const made = run('20260306', '1300', '--out', spaced);
        expect(made.status).toBe(0);
        const draftPath = path.join(spaced, 'draft_20260306_1300.md');
        const quoted = (file) => `'${file.replace(/'/g, `'\\''`)}'`;
        expect(made.stdout).toContain(`--publish ${quoted(draftPath)}`);

        fs.writeFileSync(draftPath, filled());
        // Stamped 6 March 2026: long past, so the one-day limit on a future stamp cannot bite.
        const ready = run('--publish', draftPath);
        expect(ready.status).toBe(0);
        expect(ready.stdout).toContain(`push_outlook ${quoted(path.join(spaced, FILE))}\n`);
    });

    test('will not draft into, or publish from, the directory the site serves', () => {
        const live = path.join(repoRoot, 'public', 'api', 'static', 'outlooks');
        const before = fs.readdirSync(live).sort();
        expect(run('20260306', '1300', '--out', live).status).toBe(1);
        expect(run('--publish', path.join(live, 'draft_20260306_1300.md')).status).toBe(1);
        expect(fs.readdirSync(live).sort()).toEqual(before);
    });

    test('--validate refuses a name the upload route would refuse', () => {
        // A filled outlook under any other name once printed "valid" and exited 0.
        for (const name of ['notes.md', 'outlook.md', 'draft.md', 'draft_20260306.md', 'outlook_20260306_1300.txt']) {
            fs.writeFileSync(path.join(dir, name), filled());
            const checked = run('--validate', path.join(dir, name));
            expect(checked.status).toBe(1);
            expect(checked.stdout).toContain('The filename must be outlook_YYYYMMDD_HHMM.md');
        }
        // The same text under its own name, as a draft or as an outlook, passes.
        for (const name of ['draft_20260306_1300.md', 'outlook_20260306_1300.md']) {
            fs.writeFileSync(path.join(dir, name), filled());
            expect(run('--validate', path.join(dir, name)).status).toBe(0);
        }
    });

    test('a missing file, a wrong name and a bad date are failures', () => {
        expect(run('--validate', path.join(dir, 'nothing.md')).status).toBe(1);
        expect(run('--validate').status).toBe(1);
        expect(run('--publish', path.join(dir, 'outlook_20260306_1300.md')).status).toBe(1);
        expect(run('20260230', '1300', '--out', dir).status).toBe(1);
        expect(run('6 March', '--out', dir).status).toBe(1);
        expect(fs.readdirSync(dir)).toEqual([]);
    });
});

describe('the pages that show an outlook', () => {
    // An outlook's rendered Markdown goes into innerHTML on the homepage and on
    // /forecast_outlooks. With raw HTML on, a tag in an outlook runs in every visitor's browser.
    const sources = [];
    const walk = (dirPath) => {
        for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
            const full = path.join(dirPath, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== '__tests__') walk(full);
            } else if (/\.(js|html)$/.test(entry.name)) {
                sources.push(full);
            }
        }
    };
    walk(path.join(repoRoot, 'views'));
    walk(path.join(repoRoot, 'public', 'js'));

    test('every Markdown renderer has raw HTML switched off', () => {
        const renderers = [];
        for (const file of sources) {
            const text = fs.readFileSync(file, 'utf8');
            for (const [call] of text.matchAll(/markdownit\s*\([^)]*\)/g)) {
                renderers.push(path.relative(repoRoot, file));
                expect({ file: path.relative(repoRoot, file), htmlOff: /\bhtml:\s*false\b/.test(call) })
                    .toEqual({ file: path.relative(repoRoot, file), htmlOff: true });
            }
        }
        expect(renderers.sort()).toEqual(['public/js/forecast_outlooks.js', 'views/index.html']);
    });
});
