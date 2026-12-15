import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

describe('snow plow trail', () => {
    it('marks each reported position with a dot and joins none of them', () => {
        // UDOT's positions are kilometres apart and out of order: joined up, they cut across fields.
        const dots = [];
        const polyline = jest.fn();
        const layer = { bindPopup() { return this; }, addTo() { return this; } };
        const context = vm.createContext({ console: { error() {} }, document: { getElementById: () => ({}) },
            L: { divIcon: value => value, marker: () => layer, polyline, layerGroup: () => layer,
                circleMarker: point => { dots.push(point); return layer; },
                markerClusterGroup: () => ({ addLayer() {}, addTo() {} }) } });
        for (const file of ['utils', 'RoadWeatherMap']) vm.runInContext(readFileSync(new URL(`../roads/${file}.js`, import.meta.url), 'utf8'), context);
        const roadMap = vm.runInContext('new RoadWeatherMap("road-map")', context);
        roadMap.map = { removeLayer() {} };
        const route = [[40.46031, -109.61428], [40.42127, -109.66842], [40.46276, -109.54968]];
        roadMap.renderSnowPlows([{ id: 1, status: 'active', latitude: 40.46276, longitude: -109.54968, route }]);
        expect(dots).toEqual(route);
        expect(polyline).not.toHaveBeenCalled();
    });
});
