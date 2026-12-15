import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

// What a traffic event's marker and popup say on the roads map. Seen on 7 Dec 2026, with US-40
// shut northbound in Vernal: the closure's marker sat under a pass's, its popup opened under the
// map's controls, and its text was cut at 100 characters, just before what was open southbound.

const read = (file) => readFileSync(new URL(`../roads/${file}.js`, import.meta.url), 'utf8');
const rect = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });

// UDOT's two events in the Basin on 7 Dec, as the site held them.
const FIBER = { id: 40057, latitude: 40.3, longitude: -110, eventType: 'roadwork', isFullClosure: false,
    name: 'Dinosaur Diamond Prehistoric Highway', roadwayName: 'Dinosaur Diamond Prehistoric Highway',
    location: 'US-40 Fiber Optics Segments C-D | PIN 21989',
    description: 'Shoulder work and possible lane shifts or closures for fiber optic cable installation. \n\nProject contact: 435-280-4700\nus40fiber@utah.gov\nhttps://udotinput.utah.gov/us40fiber' };
const SLOPE = { id: 39241, latitude: 40.357, longitude: -110.312, eventType: 'roadwork', isFullClosure: false,
    name: '3750 North', roadwayName: '3750 North', location: 'SR-87 near Altamont',
    description: 'Lane closures for slope stabilization. \n\nProject contact: 800-945-2744\nsr87slopepreservation@utah.gov\nhttps://udotinput.utah.gov/sr87slopepreservation' };
// The closure. Its first 100 characters are what UDOT sent; the popup showed no more, so the end is made up.
const CLOSURE = { id: 1, latitude: 40.44, longitude: -109.56, eventType: 'accidentsAndIncidents', isFullClosure: true,
    name: 'US 40', roadwayName: 'US 40', severity: 'Major',
    description: 'Crash, NB US-40 at MP 142.5 (1000 S, Vernal). Closed. US-40 NB: Closed. US-40 SB: Left Lane (of 2 Lanes) Closed.' };

// The map, its controls and the summary at the screen positions a 1366 px page gives them.
function roadMap() {
    const markers = [];
    const lines = [];
    const handlers = {};
    const box = { offsetWidth: 1078, offsetHeight: 628, ...rect(119, 215) };
    const leafletMap = {
        setView() { return this; }, dragging: { enable() {} }, createPane() {}, getPane: () => ({ style: {} }), remove() {},
        on(event, handler) { handlers[event] = handler; }, removeLayer() {},
        getContainer: () => rect(107, 735), getSize: () => ({ y: 628 }),
    };
    const context = vm.createContext({
        console: { error() {} }, Intl,
        document: { getElementById: () => box, querySelector: () => ({ hidden: false, ...rect(618, 707) }) },
        L: {
            map: () => leafletMap, tileLayer: () => ({ addTo() {} }), divIcon: (options) => options,
            marker(position, options) {
                const made = { position, options, addTo() {}, bindPopup(html, popupOptions) { Object.assign(this, { html, popupOptions }); } };
                markers.push(made);
                return made;
            },
            polyline() {
                const made = { bindPopup(html, popupOptions) { Object.assign(this, { html, popupOptions }); } };
                lines.push(made);
                return made;
            },
            layerGroup: () => ({ addTo() { return this; } }),
        },
    });
    for (const file of ['utils', 'RoadWeatherMap']) vm.runInContext(read(file), context);
    const made = vm.runInContext('new RoadWeatherMap("road-map")', context);
    made.initMap();
    const popups = (events) => { made.addTrafficEventsToMap(events); return markers.splice(0); };
    return { made, handlers, popups, lines };
}

describe('a traffic event on the roads map', () => {
    it('shows UDOT\'s text whole, on the lines UDOT wrote it on', () => {
        const [closure, slope] = roadMap().popups([CLOSURE, SLOPE]);
        expect(closure.html).toContain('US-40 SB: Left Lane (of 2 Lanes) Closed.</div>');
        expect(slope.html).toContain(`white-space: pre-line; overflow-wrap: anywhere;">${SLOPE.description}</div>`);
    });

    it('still shows the cut text of a server started before this change', () => {
        const { description, ...event } = SLOPE;
        const cut = `${description.slice(0, 100)}...`;
        const [popup] = roadMap().popups([{ ...event, shortDescription: cut }]);
        expect(popup.html).toContain(cut);
    });

    it('says where, from UDOT\'s location line', () => {
        const [fiber, slope, closure, same] = roadMap().popups([FIBER, SLOPE, CLOSURE, { ...SLOPE, location: ' 3750 north ' }]);
        expect(fiber.html).toContain('<strong>Where:</strong> US-40 Fiber Optics Segments C-D | PIN 21989</div>');
        expect(slope.html).toContain('<strong>Where:</strong> SR-87 near Altamont</div>');
        // None was sent for the closure, and one that only repeats the title says nothing.
        expect(closure.html).not.toContain('Where:');
        expect(same.html).not.toContain('Where:');
    });

    it('names the road once', () => {
        const [fiber, crash, unnamed] = roadMap().popups([FIBER, { ...CLOSURE, name: 'Crash at 1000 South' }, { id: 2, latitude: 40.3, longitude: -110 }]);
        expect(fiber.html.match(/Dinosaur Diamond Prehistoric Highway/g)).toHaveLength(1);
        expect(fiber.html).not.toContain('Road:');
        expect(crash.html).toContain('<strong>Road:</strong> US 40</div>');
        expect(unnamed.html).toContain('<strong>Road:</strong> Unknown roadway</div>');
    });

    it('draws a full closure above every other marker, a plow\'s 2000 included', () => {
        const [closure, slope] = roadMap().popups([CLOSURE, SLOPE]);
        expect(closure.options.zIndexOffset).toBeGreaterThan(2000);
        expect(slope.options.zIndexOffset).toBe(500);
    });
});

describe('a popup that keeps clear of the map\'s controls', () => {
    it('is what an event\'s marker binds, and the line of a closed stretch', () => {
        const { popups, lines } = roadMap();
        // [40.163, -110.402] to [39.9, -110.7] in Google's polyline encoding.
        const [closure, slope] = popups([{ ...CLOSURE, encodedPolyline: 'wictFn{y`Tvjr@ney@' }, SLOPE]);
        expect(closure.popupOptions).toMatchObject({ keepClear: true });
        expect(slope.popupOptions).toMatchObject({ keepClear: true });
        expect(lines[0].popupOptions).toEqual({ keepClear: true });
    });

    it('is given the room under the controls and above the summary when it opens, and scrolls inside it', () => {
        const { handlers } = roadMap();
        const popup = { options: { keepClear: true }, update: jest.fn() };
        handlers.popupopen({ popup });
        expect(popup.options.autoPanPaddingTopLeft).toEqual([12, 120]);
        expect(popup.options.autoPanPaddingBottomRight).toEqual([12, 131]);
        expect(popup.options.maxHeight).toBe(628 - 120 - 131 - 52);
        expect(popup.update).toHaveBeenCalledTimes(1);
    });

    it('leaves alone a popup that looks after its own room', () => {
        const { handlers } = roadMap();
        const popup = { options: {}, update: jest.fn() };
        handlers.popupopen({ popup });
        expect(popup.options).toEqual({});
        expect(popup.update).not.toHaveBeenCalled();
    });
});
