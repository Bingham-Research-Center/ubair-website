import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from '@jest/globals';

const context = vm.createContext({ Intl, URL, console });
for (const name of ['utils', 'TrafficEventsManager']) {
    vm.runInContext(readFileSync(new URL(`../roads/${name}.js`, import.meta.url), 'utf8'), context);
}
const dates = vm.runInContext('formatAdvisoryDates', context);
const select = vm.runInContext('selectAdvisories', context);
const info = vm.runInContext('formatAdvisoryInfo', context);
const contacts = vm.runInContext('linkAdvisoryContacts', context);
const manager = vm.runInContext('Object.create(TrafficEventsManager.prototype)', context);
manager.expandedDescriptions = new Set();

describe('travel advisory presentation', () => {
    it('formats date ranges without times, using Mountain calendar dates', () => {
        expect(dates('2026-09-21T06:00:00Z', '2027-01-30T07:00:00Z')).toBe('Sep 21 to Jan 30, 2027');
        expect(dates('2026-11-02T07:00:00Z', '2026-11-03T06:59:00Z')).toBe('Nov 2, 2026');
    });

    it('keeps missing and invalid dates readable without inventing an epoch date', () => {
        expect(dates(null, null)).toBe('Dates not provided');
        expect(dates('bad date', '2027-01-30T07:00:00Z')).toBe('Until Jan 30, 2027');
        expect(dates('2026-09-21T06:00:00Z', null)).toBe('Sep 21, 2026 · End date not provided');
    });

    it('drops expired entries from every tab and ranks active entries by feed priority', () => {
        const now = Date.parse('2026-11-02T18:00:00Z');
        const events = [
            { id: 'old', startDate: '2026-10-01T00:00:00Z', plannedEndDate: '2026-11-01T00:00:00Z', priority: 100 },
            { id: 'routine', startDate: '2026-11-01T00:00:00Z', priority: 13 },
            { id: 'closure', startDate: '2026-11-01T00:00:00Z', priority: 30 },
            { id: 'future', startDate: '2026-11-03T00:00:00Z', priority: 99 },
            { id: 'newer', startDate: '2026-11-02T00:00:00Z', priority: 13 }
        ];
        expect(select(events, 'active', now).map(e => e.id)).toEqual(['closure', 'newer', 'routine']);
        expect(select(events, 'upcoming', now).map(e => e.id)).toEqual(['future']);
        expect(select(events, 'all', now).map(e => e.id)).toEqual(['closure', 'newer', 'routine', 'future']);
    });

    it('retains ongoing advisories without a usable end date', () => {
        const events = [{ id: 1, startDate: null, plannedEndDate: null }, { id: 2, plannedEndDate: 'unknown' }];
        expect(select(events, 'active', Date.now())).toHaveLength(2);
    });

    it('uses one road heading and omits unknown severity', () => {
        const html = manager.createEventCard({ id: 1, roadwayName: 'US 40', name: 'Project title', severity: ' Unknown ', description: 'Lane closures.' });
        expect(html).toContain('<h3 class="event-title">US 40</h3>');
        expect(html).not.toContain('<strong>Severity:</strong>');
        expect(html).not.toMatch(/<p[^>]*>US 40<\/p>/);
        expect(html).not.toContain('Project title');
        expect(manager.createEventCard({ roadwayName: 'US 40', severity: 'Major' })).toContain('<strong>Severity:</strong> Major');
    });

    it('splits pipe fragments and removes title copies without dropping useful road details', () => {
        const html = info({ roadwayName: 'US 40', comment: 'US-40 | Roadway: US 40 | US 40 at Red Creek | Renewed | Renewed' });
        expect(html.match(/<li>/g)).toHaveLength(2);
        expect(html).toContain('US 40 at Red Creek');
        expect(html).toContain('Renewed');
        expect(html).not.toContain('Roadway:');
    });

    it('links bare domains, phone numbers and email addresses from the UDOT comment format', () => {
        const html = info({ roadwayName: 'US 40', comment: 'US-40 | Currant Creek to SR-208 | Website: udotinput.utah.gov/us40renewed, Hotline: 435-352-6068, Email: us40renewed@utah.gov' });
        expect(html).toContain('href="https://udotinput.utah.gov/us40renewed"');
        expect(html).toContain('href="tel:+14353526068"');
        expect(html).toContain('href="mailto:us40renewed@utah.gov"');
        expect(html).not.toContain('Email: Email:');
        expect(html).not.toContain('Hotline: Phone:');
    });

    it('labels unlabelled contacts and supports phone extensions', () => {
        const html = contacts('435-264-3448 | us191indiancanyon@utah.gov | +1 (435) 555-1212 ext. 9');
        expect(html).toContain('Phone: <a href="tel:+14352643448"');
        expect(html).toContain('Email: <a href="mailto:us191indiancanyon@utah.gov"');
        expect(html).toContain('href="tel:+14355551212;ext=9"');
    });

    it('preserves URL queries and leaves sentence punctuation outside the link', () => {
        const html = contacts('See https://publicinput.com/Project/AccessCode?id=test%3d%3d&view=1.');
        expect(html).toContain('href="https://publicinput.com/Project/AccessCode?id=test%3d%3d&amp;view=1"');
        expect(html).toMatch(/<\/a>\.$/);
    });

    it('escapes feed markup and never creates a script URL', () => {
        const html = info({ comment: '<img src=x onerror=alert(1)> | javascript:alert(1) | https://example.org/?q=" onclick="alert(1)' });
        expect(html).not.toContain('<img');
        expect(html).toContain('&lt;img');
        expect(html).not.toMatch(/href="javascript:/i);
        expect(html).not.toContain('" onclick="');
        expect(manager.createEventCard({ roadwayName: '<script>alert(1)</script>', description: '<img src=x onerror=alert(1)>' })).not.toContain('<script>');
    });

    // #487: seen live, SR-87 roadwork was titled only "3750 North".
    it('says where the work is when UDOT gives a location', () => {
        const html = manager.createEventCard({ roadwayName: '3750 North', location: 'SR-87 near Altamont', eventType: 'roadwork' });
        expect(html).toContain('<h3 class="event-title">3750 North</h3>');
        expect(html).toContain('<span><strong>Where:</strong> SR-87 near Altamont</span>');
        expect(html.indexOf('Where:')).toBeLessThan(html.indexOf('Type:'));
    });

    it('leaves the location out when there is none or it only repeats the title', () => {
        expect(manager.createEventCard({ roadwayName: 'US 40' })).not.toContain('Where:');
        expect(manager.createEventCard({ roadwayName: 'US 40', location: '  ' })).not.toContain('Where:');
        expect(manager.createEventCard({ roadwayName: 'US 40', location: 'US-40' })).not.toContain('Where:');
        expect(manager.createEventCard({ roadwayName: 'US 40', location: '<b>Myton</b>' })).toContain('<strong>Where:</strong> &lt;b&gt;Myton&lt;/b&gt;');
    });

    it('prints the type in words, the same on the card, the map popup and the route summary', () => {
        const type = vm.runInContext('formatEventType', context);
        expect(['accidentsAndIncidents', 'roadwork', 'specialEvents', '', undefined].map(type))
            .toEqual(['Accidents and incidents', 'Roadwork', 'Special events', '', '']);
        expect(manager.createEventCard({ roadwayName: 'US 40', eventType: 'accidentsAndIncidents' }))
            .toContain('<span><strong>Type:</strong> Accidents and incidents</span>');
        expect(manager.createEventCard({ roadwayName: 'US 40', eventType: 'Unknown' })).not.toContain('Type:');
        expect(vm.runInContext('createRouteIncidentSummary', context)('US-40', [{ eventType: 'accidentsAndIncidents', description: 'Crash at milepost 110' }]))
            .toContain('<strong>Accidents and incidents:</strong>');

        const popups = [];
        const map = vm.createContext({ console, Intl, document: { getElementById: () => null },
            L: { divIcon: value => value, marker: () => ({ bindPopup: content => popups.push(content), addTo() {} }) } });
        for (const name of ['utils', 'RoadWeatherMap']) vm.runInContext(readFileSync(new URL(`../roads/${name}.js`, import.meta.url), 'utf8'), map);
        const roadMap = vm.runInContext('new RoadWeatherMap("road-map")', map);
        roadMap.map = { removeLayer() {} };
        roadMap.addRoadClosureOverlays = () => {};
        roadMap.addTrafficEventsToMap([{ id: 1, latitude: 40.3, longitude: -110, eventType: 'accidentsAndIncidents', startDate: '2026-12-07T15:00:00Z' }, { id: 2, latitude: 40.3, longitude: -110 }]);
        expect(popups[0]).toContain('<strong>Type:</strong> Accidents and incidents');
        expect(popups[1]).toContain('<strong>Type:</strong> Unknown');
    });

    it('makes no link from a full stop with no space after it', () => {
        const html = contacts('Expect delays.Use caution Mon.Fri 7 a.m.to 5 p.m.');
        expect(html).toBe('Expect delays.Use caution Mon.Fri 7 a.m.to 5 p.m.');
    });

    it('makes no link from a word that is also an address ending', () => {
        const text = 'Questions? Contact.us for more.info about the closure.';
        expect(contacts(text)).toBe(text);
    });

    it('still links an address with no "https://" that starts "www." or ends as an address does', () => {
        const html = contacts('udotinput.utah.gov/sr87slopepreservation, www.example.travel/x and UDOT.Utah.GOV.');
        expect(html).toContain('href="https://udotinput.utah.gov/sr87slopepreservation"');
        expect(html).toContain('href="https://www.example.travel/x"');
        expect(html).toContain('href="https://UDOT.Utah.GOV"');
        expect(html).toMatch(/<\/a>\.$/);
    });

    it('reads a long run of one character once, not once from every character in it', () => {
        for (const run of ['a', '.', 'a.', '-']) {
            const text = run.repeat(40000 / run.length);
            const started = performance.now();
            expect(contacts(text)).toBe(text);
            // About half a millisecond; it was 2 seconds for "a" and 2.7 for "a.".
            expect(performance.now() - started).toBeLessThan(250);
        }
    });
});
