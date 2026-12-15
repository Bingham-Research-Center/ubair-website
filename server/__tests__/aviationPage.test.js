import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import request from 'supertest';
import app from '../server.js';

// Aviation came back to dev in 1.6.1 as a finished page: KVEL runway winds, observed and
// HRRR-forecast. The placeholder panels it was parked with (METAR, TAF, icing, ...) stay parked.
// After 2.3.0 it took the weather page's three views and chart style, lost its table, and gained
// the tropopause over Vernal for forecasters (docs/features/AVIATION-PAGE.md).

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(repoRoot, file), 'utf8');

describe('aviation page', () => {
    test('is served', async () => {
        const res = await request(app).get('/aviation').expect(200);
        expect(res.text).toContain('id="crosswindChart"');
        expect(res.text).toContain('/public/js/aviation.js');
    });

    // John's calls of 7 Dec 2026: the line chart alone, drawn as the weather page draws its own.
    test('has the wind as a line chart and no table, and loads no chart library', () => {
        const html = read('views/aviation.html');
        expect(html).not.toMatch(/<table|crosswindTable/);
        expect(html).not.toMatch(/plotly/i);
        expect(html).not.toMatch(/<script[^>]+src="https?:/);
        const script = read('public/js/aviation.js');
        expect(script).not.toMatch(/Plotly|renderTable/);
        expect(script).toMatch(/from '\.\/chartStack\.js'/);
    });

    test('has the weather page\'s three views, and opens on Public', () => {
        const html = read('views/aviation.html');
        for (const view of ['public', 'industry', 'forecasters']) {
            expect(html).toContain(`id="weather-view-${view}" data-view="${view}"`);
        }
        expect(html).toMatch(/id="weather-view-public"[^>]*aria-selected="true"/);
        expect(html).toContain('/public/js/weatherViews.js');
        // The page source is the Public view: a part of another view starts hidden.
        for (const [, attributes] of html.matchAll(/<(?:section|div)\b([^>]*\bdata-views="[^"]*"[^>]*)>/g)) {
            if (!/data-views="[^"]*\bpublic\b/.test(attributes)) expect(attributes).toMatch(/\bhidden\b/);
        }
    });

    test('keeps the tropopause for forecasters, hidden until this box holds an analysis', () => {
        const html = read('views/aviation.html');
        // The wrapper belongs to the view; the section inside is shown by its own script. One
        // element must not have both jobs, or changing view would show an empty section.
        expect(html).toMatch(/<div class="aviation-aloft" data-views="forecasters" hidden>\s*<section[^>]*id="tropopause"[^>]*hidden>/);
        expect(html).not.toMatch(/<section[^>]*id="tropopause"[^>]*data-views/);
        expect(html).toContain('/public/js/tropopause.js');
        // Drawn from numbers in the browser: no figure from the hub is on the page.
        expect(html.slice(html.indexOf('<body'))).not.toMatch(/<img|\.png/);
    });

    test('has words for a phone, where the hexes are not drawn, and for a wider screen', () => {
        const html = read('views/aviation.html');
        // Each layout has its own lede and note, and the hexes' key belongs to the wide one.
        expect(html.match(/class="chart-lede trop-full-only"/g)).toHaveLength(1);
        expect(html.match(/class="chart-lede trop-compact-only"/g)).toHaveLength(1);
        expect(html).toMatch(/<ul class="chart-legend trop-full-only" id="tropopause-legend">/);
        const compact = [...html.matchAll(/<p class="[^"]*trop-compact-only"[^>]*>([^<]*)</g)].map((match) => match[1]).join(' ');
        expect(compact).not.toMatch(/\bhex/i);
        const css = read('public/css/aviation.css');
        expect(css).toMatch(/#tropopause\[data-layout="compact"\] \.trop-full-only/);
        expect(css).toMatch(/#tropopause:not\(\[data-layout="compact"\]\) \.trop-compact-only/);
    });

    // John, 7 Dec 2026: a phone may still see the chart, behind a disclosure, as a picture that
    // fills the screen sideways. It is never called a "hex plot".
    test('offers a phone the tropopause chart full screen, behind a disclosure', () => {
        const html = read('views/aviation.html');
        const more = html.match(/<details class="aviation-more trop-compact-only" id="tropopause-more">([\s\S]*?)<\/details>/);
        expect(more).not.toBeNull();
        expect(more[1]).toMatch(/<summary>The tropopause chart<\/summary>/);
        expect(more[1]).toMatch(/<button type="button"[^>]*id="tropopause-open"/);
        expect(more[1]).not.toMatch(/\bhex|plot/i);
        const dialog = html.match(/<dialog class="trop-full" id="tropopause-full"[^>]*>([\s\S]*?)<\/dialog>/);
        expect(dialog).not.toBeNull();
        expect(dialog[1]).toContain('id="tropopause-full-chart"');
        expect(dialog[1]).toContain('id="tropopause-close"');
        expect(dialog[1]).not.toMatch(/\bhex|plot|<img|\.png/i);
        const css = read('public/css/aviation.css');
        // Upright, the stage is turned a quarter-turn; and it is a picture, since a turned chart
        // would read the wrong place under a finger.
        expect(css).toMatch(/@media \(orientation: portrait\) \{\s*body\[data-page-type="aviation"\] \.trop-full-stage \{[^}]*rotate\(90deg\)/);
        expect(css).toMatch(/\.trop-full-chart \{[^}]*pointer-events: none/);
        expect(css).not.toMatch(/\bzoom\s*:/);
        // A browser with no <dialog> is not shown a button that does nothing.
        expect(read('public/js/tropopause.js')).toMatch(/typeof dialog\.showModal !== 'function'\)\) more\.remove\(\)/);
    });

    test('grades no fold in words: the count and the lamps are all it says', () => {
        const page = read('views/aviation.html') + read('public/js/tropopause.js').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
        expect(page).not.toMatch(/fold potential|potential (is |was )?(none|low|moderate|high)|likelihood of a fold|chance of a fold/i);
    });

    test('colours its drawings from tokens: no script holds a colour', () => {
        for (const file of [
            'public/js/aviation.js', 'public/js/tropopause.js', 'public/js/flightRisk.js', 'public/js/flightSources.js',
            'public/js/runwayDiagram.js', 'public/js/flightCategory.js', 'public/js/flightGuidance.js', 'public/js/airports.js',
        ]) {
            expect(read(file)).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
        }
        // The flight categories have tokens of their own, and grey is "not known" (CLAUDE.md).
        const tokens = read('public/css/theme/tokens.css');
        for (const name of ['vfr', 'mvfr', 'ifr', 'lifr', 'unknown']) expect(tokens).toMatch(new RegExp(`--flight-${name}:`));
        expect(read('public/css/aviation.css')).toMatch(/\.risk-unknown \{\s*fill: var\(--flight-unknown\)/);
    });

    // John, 8 Dec 2026: the three views share no panel. The airport picker above the tabs and the
    // glossary below them are the page's, not a view's.
    test('puts every part in one view, and none in two', () => {
        const html = read('views/aviation.html');
        const parts = [...html.matchAll(/\bdata-views="([^"]*)"/g)].map((match) => match[1].trim().split(/\s+/));
        expect(parts.length).toBeGreaterThanOrEqual(5);
        for (const views of parts) expect(views).toHaveLength(1);
        for (const view of ['public', 'industry', 'forecasters']) expect(parts.flat()).toContain(view);
        const panel = html.indexOf('id="weather-view-panel"');
        expect(html.indexOf('id="airport-picker"')).toBeLessThan(panel);
        expect(html.indexOf('id="about-heading"')).toBeGreaterThan(html.lastIndexOf('data-views='));
        for (const id of ['crosswindChart', 'risk-chart', 'sources-chart', 'metar-text', 'tropopause']) {
            expect(html.match(new RegExp(`id="${id}"`, 'g'))).toHaveLength(1);
        }
    });

    test('keeps every forecast part hidden until this box holds its data', () => {
        const html = read('views/aviation.html');
        for (const id of ['crosswind', 'flight-risk', 'flight-sources', 'airport-reports']) {
            expect(html).toMatch(new RegExp(`<section[^>]*id="${id}"[^>]*\\bhidden\\b`));
            expect(html).not.toMatch(new RegExp(`<section[^>]*id="${id}"[^>]*data-views`));
        }
        for (const file of ['public/js/flightRisk.js', 'public/js/flightSources.js']) {
            expect(read(file)).toMatch(/currentView\(\) !== '(industry|forecasters)'/);
        }
        expect(html).toContain('/public/js/flightRisk.js');
        expect(html).toContain('/public/js/flightSources.js');
    });

    // John, 8 Dec 2026: this page's switch alone says "U.S. Aviation", and it is the site's one
    // stored units choice, not one of its own.
    test('has a units switch that says "U.S. Aviation" and "Metric", on the site\'s one choice', () => {
        const html = read('views/aviation.html');
        expect(html).toMatch(/<span>U\.S\. Aviation<\/span>\s*<button[^>]*role="switch"[^>]*id="aviation-units"[\s\S]*?<span>Metric<\/span>/);
        expect(html).not.toMatch(/Imperial|°C \/ °F/);
        expect(read('public/js/aviationState.js')).toMatch(/from '\.\/units\.js'/);
        expect(read('public/js/aviationState.js')).not.toMatch(/localStorage/);
    });

    test('gives the FAA\'s definitions, and says a category is not a legal minimum', () => {
        const html = read('views/aviation.html');
        expect(html).toContain('AIM 7-1-7');
        expect(html).toContain('14 CFR 91.155');
        expect(html).toMatch(/not a legal minimum/);
        expect(html).toMatch(/"CLR" means no cloud found at or below 12,000 ft/);
    });

    // REFS is a count of members, NBM a calibrated chance, HRRR one run's answer: never blended.
    test('keeps the three sources apart in words, and adds nothing up', () => {
        const scripts = ['public/js/flightSources.js', 'public/js/flightGuidance.js', 'public/js/flightRisk.js']
            .map((file) => read(file).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
        expect(scripts).not.toMatch(/REFS[^\n]*(chance|probab)/i);
        expect(scripts).not.toMatch(/(average|mean|blend)\w*\(/i);
        expect(read('views/aviation.html')).toMatch(/never blended/);
    });

    test('is in the sidebar and carries a disclaimer', () => {
        expect(read('public/partials/sidebar.html')).toContain('href="/aviation"');
        expect(read('public/js/disclaimers.js')).toMatch(/'\/aviation':\s*'For planning only, not a weather briefing/);
    });

    test('has no placeholder panels', () => {
        expect(read('views/aviation.html')).not.toMatch(/placeholder|coming soon|TAF\b.*coming/i);
    });
});
