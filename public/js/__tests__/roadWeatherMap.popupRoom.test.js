import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from '@jest/globals';

const rect = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });

// Opens one camera popup with the map, controls and summary at the given screen positions.
function openPopup({ map, controls, strip }) {
    const handlers = {};
    const popup = { options: {}, update() {} };
    const context = vm.createContext({ console: { error() {} },
        document: { getElementById: () => rect(...controls), querySelector: () => ({ hidden: false, ...rect(...strip) }) },
        L: { divIcon: value => value, markerClusterGroup: () => ({ addLayer() {}, addTo() {} }),
            marker: () => ({ on: (event, handler) => { handlers[event] = handler; }, bindPopup() {}, getPopup: () => popup }) } });
    for (const file of ['utils', 'RoadWeatherMap']) vm.runInContext(readFileSync(new URL(`../roads/${file}.js`, import.meta.url), 'utf8'), context);
    const roadMap = vm.runInContext('new RoadWeatherMap("road-map")', context);
    roadMap.controlActions = {};
    roadMap.map = { hasLayer: () => false, getContainer: () => rect(...map), getSize: () => ({ y: map[1] - map[0] }) };
    roadMap.renderTrafficCameras([{ id: 1, name: 'Camera', lat: 40.3, lng: -110 }], []);
    handlers.popupopen();
    return popup.options;
}

describe('camera popup room', () => {
    it('uses the whole map on a phone, where the controls and summary sit outside it', () => {
        const options = openPopup({ map: [315, 821], controls: [109, 309], strip: [829, 996] });
        expect(options.autoPanPaddingTopLeft).toEqual([12, 12]);
        expect(options.autoPanPaddingBottomRight).toEqual([12, 30]);
        expect(options.maxHeight).toBe(506 - 12 - 30 - 52);
    });

    it('keeps clear of the controls and summary where they cover the map', () => {
        const options = openPopup({ map: [107, 735], controls: [119, 215], strip: [618, 707] });
        expect(options.autoPanPaddingTopLeft).toEqual([12, 120]);
        expect(options.autoPanPaddingBottomRight).toEqual([12, 131]);
    });
});
