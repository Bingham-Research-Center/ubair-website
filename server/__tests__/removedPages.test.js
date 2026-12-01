import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import request from 'supertest';
import app from '../server.js';

// Rule since the v1.6.0 relaunch: a page that is not ready lives on a branch, not on dev behind
// a "Coming Soon" overlay. Agriculture, aviation and water were parked on 12 Nov 2026 (tag
// parked/pre-cleanup-2026-11-11, branch parked/unfinished-pages). Aviation came back in 1.6.1
// as a finished page (aviationPage.test.js); the other two stay parked.

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(repoRoot, file), 'utf8');

describe('pages parked off dev', () => {
    test.each(['/agriculture', '/water'])('%s is not served', async (url) => {
        await request(app).get(url).expect(404);
    });

    // A 2025 prototype that stayed routed on prod, unlinked, until the v1.6.5 cleanup.
    test('/test-viz is not served and its files are gone', async () => {
        await request(app).get('/test-viz').expect(404);
        for (const file of ['views/test-viz.html', 'public/js/test-viz.js', 'public/css/test-viz.css']) {
            expect(fs.existsSync(path.join(repoRoot, file))).toBe(false);
        }
    });

    // Leftovers found by the Sept 2026 audit (#307): a prototype page nothing routed, two scripts
    // nothing loaded, and npm scripts for an ml/ directory that was never in the repo.
    test('the dead prototype files and their npm scripts are gone', () => {
        for (const file of ['views/vis.html', 'public/css/vis.css', 'public/js/data_processor.js', 'public/js/stationMapping.js']) {
            expect(fs.existsSync(path.join(repoRoot, file))).toBe(false);
        }
        const { scripts } = JSON.parse(read('package.json'));
        expect(Object.keys(scripts).filter((name) => name.startsWith('ml:'))).toEqual([]);
        expect(JSON.stringify(scripts) + read('nodemon.json')).not.toMatch(/public\/data\//);
    });

    // Found before the v2.0.0 release: three scripts no view loaded (two earlier homepage
    // outlook loaders and a reader of public/data/ test files that no longer exist), and a
    // meteogram the Clyfar page looked up on every load for a "scenario-chart" element the
    // page does not have.
    test('the scripts nothing loads are gone, and the Clyfar page fills no missing element', () => {
        for (const file of ['public/js/index_outlook.js', 'public/js/outlook_overview.js', 'public/js/data.js']) {
            expect(fs.existsSync(path.join(repoRoot, file))).toBe(false);
        }
        const views = fs.readdirSync(path.join(repoRoot, 'views'))
            .filter((file) => file.endsWith('.html'))
            .map((file) => read(path.join('views', file)))
            .join('\n');
        expect(views).not.toMatch(/\/(index_outlook|outlook_overview|data)\.js/);

        const clyfarScript = read('public/js/forecast_air_quality.js');
        const clyfarPage = read('views/forecast_air_quality.html');
        expect(clyfarScript).not.toMatch(/scenario-chart|findLatestImage|showErrorMessage/);
        // Every element the script looks up by a fixed id is on the page, or made by the script.
        for (const [, id] of clyfarScript.matchAll(/getElementById\('([a-z0-9-]+)'\)/g)) {
            expect(clyfarPage + clyfarScript).toContain(`id="${id}"`);
        }
    });

    // A proxy to Synoptic that no page had called since the maps moved to CHPC's files. It spent
    // the site's token for any caller who asked.
    test('the unused Synoptic proxy is not served', async () => {
        await request(app).get('/api/synoptic/timeseries?stations=KVEL').expect(404);
        await request(app).get('/api/synoptic/stations').expect(404);
        expect(fs.existsSync(path.join(repoRoot, 'server/routes/synopticAPI.js'))).toBe(false);
        expect(read('public/js/api.js') + read('server/server.js')).not.toMatch(/synoptic(API|\/)/i);
    });

    // The Clyfar and weather pages carried summary panes that no upload ever filled: one said
    // "will be available soon", the other "Loading..." for good.
    test('no page waits on a summary that nothing produces', () => {
        const clyfar = read('views/forecast_air_quality.html') + read('public/js/forecast_air_quality.js');
        expect(clyfar).not.toMatch(/available soon|being prepared|llm-summaries-section|summary-card/i);
        const weather = read('views/forecast_weather.html');
        expect(weather).not.toMatch(/weather-summaries-section|Loading (plain|extended|detailed)/i);
        expect(weather).not.toMatch(/typical winter patterns/i);
    });

    test('the sidebar offers nothing that is not ready', () => {
        const sidebar = read('public/partials/sidebar.html');
        expect(sidebar).not.toMatch(/coming[- ]soon|disabled-link/i);
        expect(sidebar).not.toMatch(/href="\/(agriculture|water)"/);
        expect(sidebar).toContain('href="https://jrl.ac/team"');
    });

    test('no page or stylesheet carries a coming-soon overlay', () => {
        const files = [
            ...fs.readdirSync(path.join(repoRoot, 'views')).filter((f) => f.endsWith('.html')).map((f) => `views/${f}`),
            ...fs.readdirSync(path.join(repoRoot, 'public/css')).filter((f) => f.endsWith('.css')).map((f) => `public/css/${f}`),
        ];
        expect(files.filter((file) => /coming-soon/.test(read(file)))).toEqual([]);
    });
});
