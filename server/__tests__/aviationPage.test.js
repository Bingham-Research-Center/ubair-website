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

    test('grades no fold in words: the count and the lamps are all it says', () => {
        const page = read('views/aviation.html') + read('public/js/tropopause.js').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
        expect(page).not.toMatch(/fold potential|potential (is |was )?(none|low|moderate|high)|likelihood of a fold|chance of a fold/i);
    });

    test('colours its drawings from tokens: no script holds a colour', () => {
        for (const file of ['public/js/aviation.js', 'public/js/tropopause.js']) {
            expect(read(file)).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
        }
    });

    test('is in the sidebar and carries a disclaimer', () => {
        expect(read('public/partials/sidebar.html')).toContain('href="/aviation"');
        expect(read('public/js/disclaimers.js')).toMatch(/'\/aviation':\s*'For planning only, not a weather briefing/);
    });

    test('has no placeholder panels', () => {
        expect(read('views/aviation.html')).not.toMatch(/placeholder|coming soon|TAF\b.*coming/i);
    });
});
