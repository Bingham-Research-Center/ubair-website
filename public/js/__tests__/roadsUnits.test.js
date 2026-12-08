import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

// #485: the units switch reaches every popup, prints no "-0", and the page loads in a browser
// that blocks storage. The hidden experimental toggle, the page's other storage read, is gone.

const ROADS = new URL('../roads/', import.meta.url);
const read = (file) => readFileSync(new URL(file, ROADS), 'utf8');

function storage({ stored = null, blocked = false, full = false } = {}) {
    const values = new Map(stored ? [['unitsSystem', stored]] : []);
    const sandbox = {};
    Object.defineProperty(sandbox, 'localStorage', {
        get() {
            if (blocked) throw new Error('SecurityError: storage is blocked');
            return {
                getItem: (key) => values.get(key) ?? null,
                setItem(key, value) {
                    if (full) throw new Error('QuotaExceededError');
                    values.set(key, value);
                },
            };
        },
    });
    return { sandbox, values };
}

function unitsFor({ pageType = 'roads', ...options } = {}) {
    const { sandbox, values } = storage(options);
    sandbox.document = { body: { dataset: { pageType } } };
    const context = vm.createContext(sandbox);
    vm.runInContext(read('UnitsSystem.js'), context);
    return { units: vm.runInContext('unitsSystem', context), values };
}

describe('the roads units switch', () => {
    it('prints no "-0" at the freezing mark', () => {
        const { units } = unitsFor();
        expect(units.formatTemperature(-0.3)).toBe('0°F');
        expect(units.formatTemperatureFromCelsius(-17.9)).toBe('0°F');
        units.toggle();
        expect(units.formatTemperature(31.5)).toBe('0°C');
        expect(units.formatTemperatureFromCelsius(-0.4)).toBe('0°C');
    });

    it('prints no "-0.0" where it shows a decimal place', () => {
        const { units } = unitsFor({ pageType: 'kiosk', stored: 'metric' });
        expect(units.formatTemperatureFromCelsius(-0.04)).toBe('0.0°C');
        expect(units.formatTemperatureFromCelsius(-0.06)).toBe('-0.1°C');
    });

    it('keeps the sign of a reading that is below zero', () => {
        const { units } = unitsFor();
        expect(units.formatTemperature(-1)).toBe('-1°F');
        expect(units.formatTemperature(-10)).toBe('-10°F');
        units.toggle();
        expect(units.formatTemperature(30)).toBe('-1°C');
        expect(units.formatTemperatureFromCelsius(-0.6)).toBe('-1°C');
    });

    it('starts in U.S. units and still switches when storage is blocked', () => {
        const { units } = unitsFor({ blocked: true });
        expect(units.isMetric).toBe(false);
        expect(units.getSystemName()).toBe('U.S.');
        expect(units.formatTemperature(32)).toBe('32°F');
        expect(units.toggle()).toBe(true);
        expect(units.formatTemperature(32)).toBe('0°C');
        expect(units.toggle()).toBe(false);
    });

    it('still switches when storage takes no more', () => {
        const { units } = unitsFor({ full: true });
        expect(units.toggle()).toBe(true);
        expect(units.getSystemName()).toBe('Metric');
    });

    it('remembers the choice when storage works', () => {
        const { units, values } = unitsFor({ stored: 'metric' });
        expect(units.isMetric).toBe(true);
        units.toggle();
        expect(values.get('unitsSystem')).toBe('imperial');
    });

    it('gives a distance in the units it is on, with no ".0"', () => {
        const { units } = unitsFor();
        expect(units.formatDistance(8)).toBe('8 mi');
        expect(units.formatDistance(3.24)).toBe('3.2 mi');
        expect(units.formatDistance(undefined)).toBe('--');
        units.toggle();
        expect(units.formatDistance(8)).toBe('12.9 km');
        expect(units.formatDistance(10)).toBe('16.1 km');
        expect(units.formatDistance(10, 0)).toBe('16 km');
    });

    it('is the only roads script that touches storage', () => {
        const others = readdirSync(ROADS).filter((file) => file.endsWith('.js') && file !== 'UnitsSystem.js');
        expect(others.length).toBeGreaterThan(5);
        expect(others.filter((file) => /localStorage|sessionStorage/.test(read(file)))).toEqual([]);
    });
});

// The map with the real units switch. A popup's text is whatever its marker was bound to, opened.
function page() {
    const popups = [];
    const { sandbox } = storage();
    Object.assign(sandbox, {
        console: { error() {}, warn() {} },
        document: { body: { dataset: { pageType: 'roads' } }, getElementById: () => ({}) },
        L: {
            divIcon: (value) => value,
            marker: () => ({ on() {}, addTo() { return this; }, bindPopup(content) { popups.push(content); } }),
            markerClusterGroup: () => ({ addLayer() {}, addTo() {} }),
        },
    });
    const context = vm.createContext(sandbox);
    for (const file of ['UnitsSystem.js', 'utils.js', 'RoadWeatherMap.js']) vm.runInContext(read(file), context);
    const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
    map.map = { hasLayer: () => false, removeLayer() {} };
    return { map, units: vm.runInContext('unitsSystem', context), open: (index = 0) => popups[index]() };
}

const camera = { id: 175364, name: '200 N / SR-121 @ 300 W, RSV', lat: 40.30221, lng: -109.99724, views: [] };
const detection = {
    cameraId: '175364', snowLevel: 'none', snowDetected: false, confidence: 0.95, temperature: 37, temperatureOverride: true,
    rwisData: { stationName: 'US-40 @ MP 105 Myton', surfaceStatus: 'Damp', surfaceTemp: 36.7, distance: 8, tooDistant: false },
};

describe('a popup opened after the units switch', () => {
    it('gives a station in the new units', () => {
        const { map, units, open } = page();
        map.renderWeatherStation({
            id: 's1', name: 'US-40 @ MP 105 Myton', lat: 40.2, lng: -110.06, condition: { condition: 'green', status: 'Clear' },
            airTemperature: 31.5, surfaceTemp: 28, windSpeedAvg: 10, windSpeedGust: 20, lastUpdated: '2026-12-06T20:00:00Z',
        });
        expect(open()).toContain('<strong>Air Temperature:</strong> 32°F');
        expect(open()).toContain('<strong>Wind:</strong> 10.0 mph');
        units.toggle();
        expect(open()).toContain('<strong>Air Temperature:</strong> 0°C');
        expect(open()).toContain('<strong>Surface Temperature:</strong> -2°C');
        expect(open()).toContain('<strong>Wind:</strong> 16.1 km/h');
        expect(open()).toContain('<strong>Wind Gusts:</strong> 32.2 km/h');
        expect(open()).not.toMatch(/°F|mph/);
        units.toggle();
        expect(open()).toContain('<strong>Air Temperature:</strong> 32°F');
    });

    it('gives a camera in the new units, the station line included', () => {
        const { map, units, open } = page();
        map.renderTrafficCameras([camera], [detection]);
        expect(open()).toContain('<strong>Condition:</strong> Clear (37°F)');
        expect(open()).toContain('(8 mi)');
        expect(open()).toContain('<strong>Road Temp:</strong> 37°F');
        units.toggle();
        expect(open()).toContain('<strong>Condition:</strong> Clear (3°C)');
        expect(open()).toContain('(12.9 km)');
        expect(open()).toContain('<strong>Road Temp:</strong> 3°C');
        expect(open()).not.toMatch(/°F|\bmi\b/);
    });

    it('says how far the camera looked for a station in the new units', () => {
        const { map, units, open } = page();
        map.renderTrafficCameras([camera], [{ ...detection, rwisData: { ...detection.rwisData, distance: 14, tooDistant: true } }]);
        expect(open()).toContain('No RWIS within 10 mi');
        units.toggle();
        expect(open()).toContain('No RWIS within 16 km');
    });

    it('gives a pass in the new units', () => {
        const { map, units, open } = page();
        map.renderMountainPasses([{
            id: 14, name: 'SR-150 Bald Mountain Pass', roadway: 'SR-150', latitude: 40.68784, longitude: -110.9052,
            elevation: '10759 ft', status: 'caution', surfaceStatus: 'Unknown',
            airTemperature: 12, windSpeed: 3, windGust: 7, windDirection: 'E', visibility: '10',
        }]);
        expect(open()).toContain('<strong>Air Temp:</strong> 12°F');
        expect(open()).toContain('<strong>Wind:</strong> 3.0 mph E');
        units.toggle();
        expect(open()).toContain('<strong>Air Temp:</strong> -11°C');
        expect(open()).toContain('<strong>Wind:</strong> 4.8 km/h E');
        expect(open()).toContain('<strong>Gusts:</strong> 11.3 km/h');
        expect(open()).toContain('<strong>Visibility:</strong> 16.1 km');
    });

    it('shows no readings box for a pass that reports none', () => {
        const { map, open } = page();
        map.renderMountainPasses([{ id: 2, name: 'Wolf Creek Pass', latitude: 40.48, longitude: -111.03, status: 'open', surfaceStatus: 'Unknown' }]);
        expect(open()).not.toContain('Current Conditions');
    });
});

describe('a click on the units switch', () => {
    it('closes the open popup and asks the server for nothing', async () => {
        const fetch = jest.fn();
        const roadWeatherMap = { map: { closePopup: jest.fn() }, loadMountainPasses: jest.fn(), loadRoadWeatherData: jest.fn() };
        const context = vm.createContext({
            fetch,
            console: { error() {}, warn() {}, log() {} },
            CustomEvent: class { constructor(type, init) { Object.assign(this, { type }, init); } },
            document: { addEventListener() {}, getElementById: () => null },
            window: { roadWeatherMap, dispatchEvent() {} },
            routeDataCache: { getData: async () => ({ stations: [], events: {} }) },
        });
        vm.runInContext(read('initialization.js'), context);
        await vm.runInContext('smartRefreshRoutes()', context);
        expect(roadWeatherMap.map.closePopup).toHaveBeenCalledTimes(1);
        expect(roadWeatherMap.loadMountainPasses).not.toHaveBeenCalled();
        expect(roadWeatherMap.loadRoadWeatherData).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });
});

describe('the forecast panel', () => {
    const element = () => ({ children: [], className: '', textContent: '', append(...kids) { this.children.push(...kids); } });
    const words = (node) => [node.textContent, ...node.children.map(words)].join(' | ');

    async function forecastPopup(units, tempC) {
        globalThis.document = { readyState: 'loading', addEventListener() {}, createElement: element };
        globalThis.window = { addEventListener() {}, removeEventListener() {} };
        globalThis.unitsSystem = units;
        // The panel must take the units from the switch: storage is blocked here.
        Object.defineProperty(globalThis, 'localStorage', {
            configurable: true,
            get() { throw new Error('SecurityError: storage is blocked'); },
        });
        const { HRRRRoadForecastController } = await import('../roads/HRRRRoadForecast.js');
        return words(HRRRRoadForecastController.prototype.createForecastPopup.call({}, 'US-40', 'Vernal',
            { temp_2m: tempC, wind_gust: 5, visibility: 10, precip_1hr: 0, precip_type: 'none' },
            { level: 'ok', label: 'Clear', reason: 'no hazard' }, { hour: 3, validTime: '2026-12-07T05:00:00Z' }));
    }

    it('reads the units from the switch, not from storage, and prints no "-0"', async () => {
        const { units } = unitsFor({ blocked: true });
        expect(await forecastPopup(units, -17.9)).toContain('Temperature | 0°F');
        expect(await forecastPopup(units, -17.9)).toContain('11 mph');
        units.toggle();
        expect(await forecastPopup(units, -0.4)).toContain('Temperature | 0°C');
        expect(await forecastPopup(units, -0.4)).toContain('18 km/h');
        expect(await forecastPopup(units, -3)).toContain('Temperature | -3°C');
    });
});

describe('the experimental road toggle', () => {
    it('is gone from the page, its scripts and its styles', () => {
        const css = (file) => readFileSync(new URL(`../../css/${file}`, import.meta.url), 'utf8');
        const sources = [
            readFileSync(new URL('../../../views/roads.html', import.meta.url), 'utf8'),
            read('RoadWeatherMap.js'), read('initialization.js'), css('roads.css'), css('roads-page.css'),
        ];
        for (const source of sources) expect(source).not.toMatch(/experimental|per-?view/i);
    });
});

describe('the words on every units switch (#552)', () => {
    const view = name => readFileSync(new URL(`../../../views/${name}.html`, import.meta.url), 'utf8');

    it.each(['roads', 'index', 'live_aq'])('%s says "U.S." and "Metric", never "Imperial" or a bare °C and °F', (name) => {
        const html = view(name);
        expect(html).toMatch(/>U\.S\.</);
        expect(html).not.toMatch(/Imperial/i);
        expect(html).not.toMatch(/>\s*°[CF]\s*</);
        expect(html).not.toMatch(/Celsius and Fahrenheit|°C \/ °F/);
    });

    it('the roads switch names the units it is on', () => {
        expect(view('roads')).toContain('<span id="units-label">U.S.</span>');
    });
});
