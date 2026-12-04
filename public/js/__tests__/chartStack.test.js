import fs from 'fs';
import { NARROW_PX, hourTicks, labelEvery, nearestIndex, stackLayout } from '../chartStack.js';

// The stack of panels the town chart is drawn with: one time axis, one pointer.

const HOUR = 3600000;
const START = Date.parse('2026-11-20T04:00:00Z'); // 9 PM MST, Thu 19 Nov
const hourly = (count) => Array.from({ length: count }, (_, i) => START + i * HOUR);

describe('stackLayout', () => {
    test('stacks the panels top to bottom with room above each for its title', () => {
        const layout = stackLayout(800, [160, 92, 56]);
        expect(layout.panels.map((panel) => panel.bottom - panel.top)).toEqual([160, 92, 56]);
        expect(layout.panels[0].top).toBeGreaterThanOrEqual(20);
        for (let i = 1; i < layout.panels.length; i += 1) {
            expect(layout.panels[i].top - layout.panels[i - 1].bottom).toBeGreaterThanOrEqual(20);
        }
        expect(layout.axisY).toBe(layout.panels.at(-1).bottom);
        expect(layout.height).toBeGreaterThan(layout.axisY + 20); // the time labels
    });

    test('every panel shares the same left and right edge, tighter on a phone', () => {
        const wide = stackLayout(800, [100, 100]);
        const phone = stackLayout(NARROW_PX - 1, [100, 100]);
        expect(wide.left).toBeGreaterThan(phone.left);
        expect(800 - wide.right).toBeGreaterThan((NARROW_PX - 1) - phone.right);
        expect(phone.right).toBeLessThan(NARROW_PX - 1);
    });

    test('no panels is an empty frame that still gives the edges', () => {
        const frame = stackLayout(600, []);
        expect(frame.panels).toEqual([]);
        expect(frame.right).toBeGreaterThan(frame.left);
    });
});

describe('labelEvery', () => {
    test('every three hours on a wide chart and every six on a phone, for an 18-hour run', () => {
        expect(labelEvery(19, 734)).toBe(3);
        expect(labelEvery(19, 320)).toBe(6);
    });

    test('a longer run is labelled further apart, never closer than the labels are wide', () => {
        expect(labelEvery(49, 734)).toBe(6);
        expect(labelEvery(49, 320)).toBe(12);
        for (const [count, width] of [[19, 300], [49, 300], [49, 900], [7, 200]]) {
            expect((width / (count - 1)) * labelEvery(count, width)).toBeGreaterThanOrEqual(64);
        }
    });

    test('a single time, or no width, needs no thinning', () => {
        expect(labelEvery(1, 500)).toBe(1);
        expect(labelEvery(19, 0)).toBe(1);
    });
});

describe('nearestIndex', () => {
    const times = hourly(4);

    test('the time nearest the pointer', () => {
        expect(nearestIndex(times, START + 0.4 * HOUR)).toBe(0);
        expect(nearestIndex(times, START + 0.6 * HOUR)).toBe(1);
        expect(nearestIndex(times, START - 5 * HOUR)).toBe(0);
        expect(nearestIndex(times, START + 50 * HOUR)).toBe(3);
    });

    test('works for times that are not evenly spaced, and says -1 for none', () => {
        expect(nearestIndex([0, 3, 6, 12, 18], 10)).toBe(3);
        expect(nearestIndex([], 10)).toBe(-1);
    });
});

describe('hourTicks', () => {
    test('clock labels in Mountain time, with the day on the first and where it changes', () => {
        expect(hourTicks(hourly(7), 3).map((tick) => tick.text)).toEqual(['Thu 9 PM', 'Fri 12 AM', '3 AM']);
    });

    test('the first label starts at its tick and the last ends at its tick, so neither is cut off', () => {
        const ticks = hourTicks(hourly(7), 3);
        expect(ticks.map((tick) => tick.anchor)).toEqual(['start', 'middle', 'end']);
        expect(ticks.map((tick) => tick.t)).toEqual([START, START + 3 * HOUR, START + 6 * HOUR]);
    });
});

describe('the module', () => {
    const source = fs.readFileSync(new URL('../chartStack.js', import.meta.url), 'utf8');

    test('one pointer line and one target for the whole stack', () => {
        expect(source.match(/class: 'chart-cursor'/g)).toHaveLength(1);
        expect(source.match(/class: 'chart-hit chart-stack-hit'/g)).toHaveLength(1);
    });

    test('reads a time by pointing: there is no zoom, no pan and no chart library', () => {
        expect(source).not.toMatch(/wheel|zoom\(|Plotly|dblclick/);
        expect(source).not.toMatch(/\bfetch\(/);
        expect(source).not.toMatch(/#[0-9a-fA-F]{6}\b|rgba?\(\s*\d|style=["'`]/);
    });
});
