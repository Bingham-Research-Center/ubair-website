import { describe, it, expect } from '@jest/globals';
import { createStationPopup, describeObservedTime } from '../mapUtils.js';

// One popup for both AQ maps. The feed is raw SI with its own unit names (api.js does not
// convert), so these fixtures use the units the feed actually sends.
const UNITS = {
    Ozone: 'ppb', NOx: 'ppb', 'PM2.5': 'ug/m3', Temperature: 'Celsius',
    'Wind Speed': 'm/s', 'Wind Direction': 'Degrees', 'Snow Depth': 'Millimeters'
};
const NOW = new Date('2026-11-12T10:42:00Z'); // 3:42 am MST

// The popup's rows as "label: value" text, markup stripped.
function rows(html) {
    return [...html.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)]
        .map(([, label, value]) => `${label}: ${value.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()}`);
}

describe('createStationPopup', () => {
    const myton = {
        Ozone: 17, NOx: 4.8, Temperature: 0.7, 'Wind Speed': 2.4, 'Wind Direction': 292,
        'Snow Depth': 0, Pressure: 102000
    };

    it('lists ozone, then other pollutants, then the weather on one line, converted for display', () => {
        const html = createStationPopup('Myton', myton, { units: UNITS, now: NOW });
        expect(rows(html)).toEqual([
            'Ozone: 17 ppb Good',
            'NOx: 4.8 ppb',
            'Weather: 33 °F · wind WNW 5 mph · snow depth 0 in'
        ]);
    });

    it('switches to °C, m/s and cm together', () => {
        const html = createStationPopup('Myton', { ...myton, 'Snow Depth': 120 }, { units: UNITS, imperial: false, now: NOW });
        expect(rows(html).slice(2)).toEqual(['Weather: 1 °C · wind WNW 2 m/s · snow depth 12 cm']);
    });

    // Fewer rows keep the popup short, so the map does not jump to make room for it (John, 14 Dec).
    it('puts several other pollutants on one row, so a station has at most three', () => {
        const html = createStationPopup('Ouray', { ...myton, 'PM2.5': 3.2, NO2: 2.1 }, { units: UNITS, now: NOW });
        expect(rows(html)).toEqual([
            'Ozone: 17 ppb Good',
            'Other: PM2.5 3.2 µg/m³ · NOx 4.8 ppb · NO2 2.1',
            'Weather: 33 °F · wind WNW 5 mph · snow depth 0 in'
        ]);
    });

    it('names the pollutants "Air" when the station has no ozone', () => {
        const html = createStationPopup('WBB', { 'PM2.5': 3.2, NOx: 4.8 }, { units: UNITS, now: NOW });
        expect(rows(html)).toEqual(['Air: PM2.5 3.2 µg/m³ · NOx 4.8 ppb']);
    });

    it('carries the 7-day trend beside ozone only when one is given (Live AQ)', () => {
        const plain = createStationPopup('Roosevelt', { Ozone: 30 }, { units: UNITS, now: NOW });
        expect(plain).not.toContain('aq-trend');
        const html = createStationPopup('Roosevelt', { Ozone: 30 }, { units: UNITS, now: NOW, trend: { stid: 'QRS', d: 'M0 8 L48 4' } });
        expect(html).toContain('<button type="button" class="aq-trend" data-stid="QRS"');
        expect(html).toContain('aria-label="Ozone at Roosevelt over the last 7 days: open the chart"');
        expect(html).toContain('<path d="M0 8 L48 4"/>');
        expect(rows(html)).toEqual(['Ozone: 30 ppb Good']);
    });

    it('escapes what goes into the trend button', () => {
        const html = createStationPopup('<b>', { Ozone: 30 }, { units: UNITS, now: NOW, trend: { stid: '"x', d: 'M0 0' } });
        expect(html).toContain('data-stid="&quot;x"');
        expect(html).toContain('Ozone at &lt;b&gt;');
    });

    // Live AQ printed "Wind Direction: N Degrees" and "Snow Depth: 0.0 Millimeters".
    it('never prints the feed unit names', () => {
        const html = createStationPopup('Myton', myton, { units: UNITS, now: NOW });
        expect(html).not.toMatch(/Degrees|Millimeters|Celsius/);
    });

    // A popup must never show a Celsius number labelled °F (CLAUDE.md, Data pipeline).
    it('leaves out a value whose unit it does not know rather than guess', () => {
        const html = createStationPopup('X', { Temperature: 30, Ozone: 40 }, { units: { Temperature: 'furlongs', Ozone: 'ppb' }, now: NOW });
        expect(rows(html)).toEqual(['Ozone: 40 ppb Good']);
    });

    it('colours ozone by its EPA band', () => {
        const html = createStationPopup('X', { Ozone: 72 }, { units: UNITS, now: NOW });
        expect(html).toContain('data-status="sensitive"');
        expect(rows(html)).toEqual(['Ozone: 72 ppb Unhealthy for sensitive groups']);
    });

    it('says calm instead of 0 mph', () => {
        const html = createStationPopup('X', { 'Wind Speed': 0.1, 'Wind Direction': 90 }, { units: UNITS, now: NOW });
        expect(rows(html)).toEqual(['Wind: Calm']);
    });

    it('says so when a station has reported nothing', () => {
        const html = createStationPopup('Horsepool', { Ozone: null, Temperature: null }, { units: UNITS, now: NOW });
        expect(rows(html)).toEqual([]);
        expect(html).toContain('No recent observations from this station.');
    });

    it('escapes station names taken from metadata', () => {
        expect(createStationPopup('<b>Bad</b>', {}, { now: NOW })).toContain('&lt;b&gt;Bad&lt;/b&gt;');
    });

    it('links road weather stations to the roads page', () => {
        expect(createStationPopup('Daniels Summit', { Temperature: 1 }, { units: UNITS, isRoadStation: true, now: NOW }))
            .toContain('href="/roads"');
    });
});

describe('createStationPopup for a quiet station', () => {
    it('gives the day a monitor stopped reporting', () => {
        const html = createStationPopup('Horsepool', {}, { notReportingSince: '2025-09-03', now: NOW });
        expect(html).toContain('Not reporting since Sep 3, 2025');
        expect(html).toContain('is-stale');
        expect(rows(html)).toEqual([]);
    });

    it('gives the time of the last report when a station has gone quiet', () => {
        const html = createStationPopup('Neola', {}, { lastReportAt: '2026-11-11T22:00:00Z', now: NOW });
        expect(html).toContain('Last report Nov 11, 3:00 pm MT · 13 h ago');
        expect(html).toContain('No recent observations from this station.');
    });

    it('prefers a newer last report to the day the registry says it stopped', () => {
        const html = createStationPopup('Horsepool', {}, {
            notReportingSince: '2025-09-03', lastReportAt: '2026-11-11T22:00:00Z', now: NOW
        });
        expect(html).toContain('Last report Nov 11');
        expect(html).not.toContain('Not reporting since');
    });

    it('gives a station on the same spot one row: its name, its readings, and its time when it differs', () => {
        const html = createStationPopup('Dinosaur NM', { Ozone: 34 }, {
            units: UNITS, observedAt: '2026-11-12T10:00:00Z', now: NOW,
            companions: [{
                name: 'Dinosaur NM co-op', measurements: { 'Snow Depth': 0 },
                observedAt: '2026-11-11T22:00:00Z', shownAt: { 'Snow Depth': '2026-11-11T22:00:00Z' }
            }]
        });
        expect(rows(html)).toEqual(['Ozone: 34 ppb Good', 'Dinosaur NM co-op: snow depth 0 in Nov 11, 3:00 pm']);
        expect(html).toContain('Snow depth is a once-a-day report.');
    });

    it('does not call a fresh snow depth a daily report', () => {
        const html = createStationPopup('Altamont', { 'Snow Depth': 101.6 }, {
            units: UNITS, observedAt: '2026-11-12T10:00:00Z', shownAt: { 'Snow Depth': '2026-11-12T10:00:00Z' }, now: NOW
        });
        expect(rows(html)).toEqual(['Snow depth: 4 in']);
        expect(html).not.toContain('once-a-day');
    });
});

describe('describeObservedTime', () => {
    it('gives Mountain time and age', () => {
        expect(describeObservedTime('2026-11-12T10:30:00Z', NOW)).toEqual({
            text: 'Observed 3:30 am MT · 12 min ago', stale: false
        });
    });

    it('is not stale inside three hours', () => {
        expect(describeObservedTime('2026-11-12T08:00:00Z', NOW).stale).toBe(false);
        expect(describeObservedTime('2026-11-12T07:40:00Z', NOW).stale).toBe(true);
    });

    it('adds the date when the reading is from another day, and flags it stale', () => {
        expect(describeObservedTime('2026-11-11T22:00:00Z', NOW)).toEqual({
            text: 'Observed Nov 11, 3:00 pm MT · 13 h ago', stale: true
        });
    });

    it('returns null for no time', () => {
        expect(describeObservedTime(null, NOW)).toBeNull();
        expect(describeObservedTime('not a date', NOW)).toBeNull();
    });
});
