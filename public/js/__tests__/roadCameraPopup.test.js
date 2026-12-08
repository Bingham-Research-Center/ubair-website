import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from '@jest/globals';

// The camera popup says when no picture was read, and why (#480). The verdict here is the one
// the page had for a Roosevelt camera on the evening of 4 Dec 2026: "Clear" at 95% from the
// Myton station's pavement reading, during the storm.

function popupFor(detection) {
    const popups = [];
    const context = vm.createContext({
        console: { error() {} },
        document: { getElementById: () => ({}) },
        unitsSystem: { formatTemperature: (value) => `${Math.round(value)}°F`, formatDistance: (miles) => `${miles} mi` },
        L: {
            divIcon: (value) => value,
            marker: () => ({ on() {}, bindPopup(html) { popups.push(html); } }),
            markerClusterGroup: () => ({ addLayer() {}, addTo() {} }),
        },
    });
    for (const file of ['utils', 'RoadWeatherMap']) {
        vm.runInContext(readFileSync(new URL(`../roads/${file}.js`, import.meta.url), 'utf8'), context);
    }
    const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
    map.map = { hasLayer: () => false };
    map.renderTrafficCameras([{ id: 175364, name: '200 N / SR-121 @ 300 W, RSV', lat: 40.30221, lng: -109.99724, views: [] }],
        [{ cameraId: '175364', ...detection }]);
    // The popup's text is built when it opens.
    return popups[0]();
}

const skipped = {
    snowLevel: 'none', snowDetected: false, confidence: 0.95, temperature: 37, temperatureOverride: true,
    reason: 'Using road surface temp. Too warm for snow (37°F)',
    rwisData: { stationName: 'US-40 @ MP 105 Myton', surfaceStatus: 'Damp', surfaceTemp: 36.7, distance: 8, tooDistant: false },
};

describe('the camera popup', () => {
    it('says a skipped picture was not read, and why', () => {
        const popup = popupFor(skipped);
        expect(popup).toContain('<strong>Condition:</strong> Clear (37°F)');
        expect(popup).toContain('<strong>Picture not read:</strong> Using road surface temp. Too warm for snow (37°F)');
        expect(popup).not.toContain('Snow Level');
    });

    it('says nothing of the kind for a picture that was read', () => {
        const popup = popupFor({ ...skipped, snowLevel: 'light', snowDetected: true, confidence: 0.72, temperatureOverride: false, reason: null });
        expect(popup).toContain('<strong>Snow Level:</strong> light');
        expect(popup).not.toContain('Picture not read');
    });

    it('prints no reason that belongs to a picture that was read', () => {
        expect(popupFor({ ...skipped, temperatureOverride: false })).not.toContain('Picture not read');
    });

    it.each([null, undefined, '', '   '])('adds no line for a verdict saved without a reason (%j)', (reason) => {
        const popup = popupFor({ ...skipped, reason });
        expect(popup).toContain('<strong>Condition:</strong> Clear (37°F)');
        expect(popup).not.toContain('Picture not read');
        expect(popup).not.toMatch(/>\s*(null|undefined)\s*</);
    });

    it('prints the reason as text, never as markup', () => {
        const popup = popupFor({ ...skipped, reason: '<img src=x onerror=alert(1)>' });
        expect(popup).toContain('<strong>Picture not read:</strong> &lt;img src=x onerror=alert(1)&gt;');
        expect(popup).not.toContain('<img src=x');
    });
});
