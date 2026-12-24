// The numbers the Clyfar page can print in its grids (Forecasters, on request), the ink they
// are printed in, and the switch that shows them.

import fs from 'fs';
import { NUMBER_MIN_COLUMN, drawGrid, possibilityText, shareText } from '../clyfarGrid.js';
import { blendRgb, contrastRatio, lightInkReads } from '../themeTokens.js';

const read = (file) => fs.readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8');

describe('a cell\'s number', () => {
    test('a possibility prints as the tables print it, never as a percentage', () => {
        expect([0.38, 0.5, 1, 0.044, 0.156].map(possibilityText)).toEqual(['0.38', '0.50', '1.00', '0.04', '0.16']);
        expect(possibilityText(0.003)).toBe('<0.01');
        expect(possibilityText(1.4)).toBe('1.00');
        for (const nothing of [0, null, undefined, Number.NaN, -0.1]) expect(possibilityText(nothing)).toBe('');
    });

    test('a share prints as a percentage of the runs, as its table does', () => {
        expect([0.03, 0.13, 0.1, 1].map(shareText)).toEqual(['3%', '13%', '10%', '100%']);
        expect(shareText(0.001)).toBe('<1%');
        for (const nothing of [0, null, undefined]) expect(shareText(nothing)).toBe('');
    });
});

describe('ink', () => {
    // The theme's light colours, from tokens.css: a token's first definition, followed through var().
    const tokens = read('public/css/theme/tokens.css');
    const rgbOf = (name) => {
        const value = tokens.match(new RegExp(`${name}:\\s*([^;]+);`))[1].trim();
        const reference = value.match(/^var\((--[a-z0-9-]+)\)$/);
        if (reference) return rgbOf(reference[1]);
        const hex = value.match(/^#([0-9a-f]{6})$/i)[1];
        return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
    };
    const surface = rgbOf('--color-surface');
    const dark = rgbOf('--color-text');
    const light = rgbOf('--color-on-clyfar');
    const TONES = ['--clyfar-level-background', '--clyfar-level-moderate', '--clyfar-level-elevated', '--clyfar-level-extreme', '--clyfar-share'];
    const cell = (tone, opacity) => blendRgb(rgbOf(tone), opacity, surface);

    test('the contrast ratio is WCAG 2\'s', () => {
        expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
        expect(contrastRatio(surface, surface)).toBe(1);
        expect(blendRgb([0, 0, 0], 0.5, [255, 255, 255])).toEqual([128, 128, 128]);
    });

    test('on every level\'s colour and the shares\' ink, at any shade, the ink chosen reads at 3.5:1 or more', () => {
        for (const tone of TONES) {
            for (let step = 10; step <= 100; step += 5) {
                const under = cell(tone, step / 100);
                const chosen = lightInkReads(under, dark, light) ? light : dark;
                expect(contrastRatio(under, chosen)).toBeGreaterThanOrEqual(3.5);
            }
        }
    });

    test('pale cells take dark ink; the darkest red, purple and ink cells light; gold never', () => {
        for (const tone of TONES) expect(lightInkReads(cell(tone, 0.2), dark, light)).toBe(false);
        for (const tone of ['--clyfar-level-elevated', '--clyfar-level-extreme', '--clyfar-share']) expect(lightInkReads(cell(tone, 1), dark, light)).toBe(true);
        for (let step = 10; step <= 100; step += 10) expect(lightInkReads(cell('--clyfar-level-moderate', step / 100), dark, light)).toBe(false);
    });
});

describe('drawing', () => {
    // A stand-in for the few DOM calls drawGrid makes.
    const node = (tag) => ({
        tag,
        attributes: {},
        children: [],
        setAttribute(name, value) { this.attributes[name] = value; },
        append(...nodes) { this.children.push(...nodes); },
        replaceChildren(...nodes) { this.children = nodes; },
        addEventListener() {},
    });
    beforeAll(() => { globalThis.document = { createElementNS: (namespace, tag) => node(tag) }; });
    afterAll(() => { delete globalThis.document; });

    // Without a document the theme cannot be read, so each drawing says which ink it wants.
    const draw = (width, inkOnDark = () => false) => {
        const box = node('div');
        drawGrid({
            box,
            width,
            dates: ['2026-12-18', '2026-12-19', '2026-12-20'],
            rows: [
                { label: 'Moderate', className: 'clyfar-cell-moderate', values: [0, 0.38, null] },
                { label: 'Background', className: 'clyfar-cell-background', values: [1, 0.003, 1] },
            ],
            numberText: possibilityText,
            inkOnDark,
            ariaLabel: 'a test grid',
        });
        return box.children[0].children.filter((child) => child.tag === 'text' && String(child.attributes.class).startsWith('clyfar-cell-number'));
    };

    test('a number in each cell above zero; none in an empty cell or a missing day', () => {
        expect(draw(600).map((text) => text.children[0])).toEqual(['0.38', '1.00', '<0.01', '1.00']);
    });

    test('no numbers where a day\'s column is narrower than NUMBER_MIN_COLUMN', () => {
        expect(NUMBER_MIN_COLUMN).toBe(34);
        expect(draw(150)).toEqual([]);
    });

    test('the ink is the one inkOnDark asks for', () => {
        const classes = draw(600, (row, opacity) => row.className === 'clyfar-cell-background' && opacity === 1).map((text) => text.attributes.class);
        expect(classes).toEqual(['clyfar-cell-number', 'clyfar-cell-number is-on-dark', 'clyfar-cell-number', 'clyfar-cell-number is-on-dark']);
    });

    test('a grid asked for no numbers prints none', () => {
        const box = node('div');
        drawGrid({ box, width: 600, dates: ['2026-12-18'], rows: [{ label: 'Moderate', className: 'clyfar-cell-moderate', values: [0.5] }], ariaLabel: 'a test grid' });
        expect(box.children[0].children.some((child) => String(child.attributes.class).startsWith('clyfar-cell-number'))).toBe(false);
    });
});

describe('the page', () => {
    const page = read('views/forecast_air_quality.html');
    const css = read('public/css/clyfar-forecast.css');
    const script = read('public/js/forecast_air_quality.js');

    test('the switch belongs to the Forecasters view alone, and starts off', () => {
        const button = page.match(/<button[^>]*id="clyfar-numbers"[^>]*>/)[0];
        expect(button).toContain('aria-pressed="false"');
        expect(button).toContain('data-views="forecasters"');
    });

    test('the numbers show only while the switch is on in the Forecasters view', () => {
        expect(css).toMatch(/\.clyfar-cell-number \{[^}]*display: none;/);
        expect(css).toContain('.weather-view-panel[data-view="forecasters"].clyfar-numbers-on .clyfar-cell-number {\n    display: inline;');
    });

    test('every grid is offered its numbers', () => {
        expect(script.match(/numberText: possibilityText/g)).toHaveLength(3);
        // The shares, and the shares in each of the last eight forecasts.
        expect(script.match(/numberText: shareText/g)).toHaveLength(2);
    });

    test('reads its colours through the token module that imports nothing, not the map\'s', () => {
        const grid = read('public/js/clyfarGrid.js');
        expect(grid).toMatch(/from '\.\/themeTokens\.js'/);
        expect(grid + script).not.toMatch(/themeColours\.js/);
        expect(read('public/js/themeTokens.js')).not.toMatch(/^import /m);
    });
});
