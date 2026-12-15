import fs from 'fs';
import { unitsForView } from '../weatherUnits.js';

// Issue 552, part 2: the weather page's units switch.
describe('the weather page\'s units', () => {
    test('Public and Industry follow the reader\'s choice; Forecasters stays in U.S. units', () => {
        expect(['public', 'industry', 'forecasters'].map((view) => unitsForView(view, 'metric'))).toEqual(['metric', 'metric', 'us']);
        expect(['public', 'industry', 'forecasters'].map((view) => unitsForView(view, 'us'))).toEqual(['us', 'us', 'us']);
        expect(unitsForView('public', undefined)).toBe('us');
    });

    test('the switch sits beside the view tabs, says "U.S." and "Metric", and is loaded before the drawings', () => {
        const html = fs.readFileSync(new URL('../../../views/forecast_weather.html', import.meta.url), 'utf8');
        const bar = html.slice(html.indexOf('class="weather-views-bar"'), html.indexOf('id="weather-view-panel"'));
        expect(bar).toContain('id="weather-view-tabs"');
        expect(bar).toMatch(/<span aria-hidden="true">U\.S\.<\/span>\s*<button[^>]*role="switch"[^>]*id="weather-units-toggle"/);
        expect(bar).toContain('<span aria-hidden="true">Metric</span>');
        expect(bar).not.toMatch(/Imperial|°C \/ °F/);
        const at = (script) => html.indexOf(`/public/js/${script}`);
        expect(at('weatherUnits.js')).toBeGreaterThan(at('weatherViews.js'));
        expect(at('weatherUnits.js')).toBeLessThan(at('weatherHazards.js'));
    });
});
