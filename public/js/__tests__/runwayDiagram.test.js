import { describe, it, expect } from '@jest/globals';
import { airportById } from '../airports.js';
import { DIAGRAM_PX, diagramLabel, diagramLayout } from '../runwayDiagram.js';

// The runway diagrams beside each airport's name: north up, one scale for all four, each
// runway's published number at its own threshold.

const layout = (id) => diagramLayout(airportById(id));
const length = (r) => Math.hypot(r.x2 - r.x1, r.y2 - r.y1);

describe('runway diagrams', () => {
    it('draws Vernal\'s runway north to south, with 17 at the north end and 35 at the south', () => {
        const { runways, labels } = layout('KVEL');
        expect(Math.abs(runways[0].x2 - runways[0].x1)).toBeLessThan(1);
        const byName = Object.fromEntries(labels.map((label) => [label.designator, label]));
        expect(byName['17'].y).toBeLessThan(byName['35'].y);
    });

    it('draws Roosevelt and Rangely west to east, 07 at the west end', () => {
        for (const id of ['K74V', 'K4V0']) {
            const byName = Object.fromEntries(layout(id).labels.map((label) => [label.designator, label]));
            expect(byName['07'].x).toBeLessThan(byName['25'].x);
            // 077° and 083° true: mostly across the box, a little up to the east.
            const [runway] = layout(id).runways;
            expect(Math.abs(runway.x2 - runway.x1)).toBeGreaterThan(3 * Math.abs(runway.y2 - runway.y1));
            expect(byName['25'].y).toBeLessThan(byName['07'].y);
        }
    });

    it('draws every airport at one scale, so a longer runway is longer', () => {
        expect(length(layout('KVEL').runways[0])).toBeGreaterThan(length(layout('KU69').runways[0]));
        expect(length(layout('KU69').runways[0])).toBeGreaterThan(length(layout('KU69').runways[1]));
    });

    it('marks Duchesne\'s dirt runway as unpaved, and keeps every number inside the box', () => {
        expect(layout('KU69').runways.map((runway) => runway.paved)).toEqual([true, false]);
        for (const id of ['KVEL', 'K74V', 'K4V0', 'KU69']) {
            for (const label of layout(id).labels) {
                expect(label.x).toBeGreaterThan(0);
                expect(label.x).toBeLessThan(DIAGRAM_PX);
                expect(label.y).toBeGreaterThan(0);
                expect(label.y).toBeLessThan(DIAGRAM_PX);
            }
        }
    });

    it('says what it shows to a screen reader', () => {
        expect(diagramLabel(airportById('KU69'))).toBe('Duchesne Municipal: runway 17/35, 5,800 ft, asphalt; runway 08/26, 3,091 ft, dirt.');
    });
});
