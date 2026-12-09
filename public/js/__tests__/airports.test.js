import { describe, it, expect } from '@jest/globals';
import {
    AIRPORTS, airportById, airportFromSearch, crosswindPrefix, endForHeading, headingGap, runwayLabel, searchWithAirport,
} from '../airports.js';

// The airports on /aviation, from the FAA's NASR data (cycle of 26 Nov 2026). These tests check
// the table against itself: the published positions must give the published headings and
// lengths, and the published numbers must follow the magnetic heading.

const R = 6371008.8;
const rad = (deg) => (deg * Math.PI) / 180;
function bearing(a, b) {
    const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
function metres(a, b) {
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
}

describe('the FAA table', () => {
    it('has the four airports, Vernal first', () => {
        expect(AIRPORTS.map((airport) => airport.id)).toEqual(['KVEL', 'K74V', 'K4V0', 'KU69']);
    });

    it('runs each runway from its own threshold along its true heading, and is as long as published', () => {
        for (const airport of AIRPORTS) {
            for (const runway of airport.runways) {
                const [a, b] = runway.ends;
                expect(headingGap(bearing(a, b), a.trueHeading)).toBeLessThan(1.5);
                expect(headingGap(bearing(b, a), b.trueHeading)).toBeLessThan(1.5);
                expect(Math.abs(metres(a, b) / 0.3048 - runway.lengthFt) / runway.lengthFt).toBeLessThan(0.02);
            }
        }
    });

    // Runway numbers come from the magnetic heading (about 10° east of true here, 2020).
    it('numbers every runway from its magnetic heading, which is why two would be wrong from the true one', () => {
        for (const airport of AIRPORTS) {
            for (const end of airport.runways.flatMap((runway) => runway.ends)) {
                const magnetic = (end.trueHeading - 10 + 360) % 360;
                const number = Math.round(magnetic / 10) || 36;
                expect(Math.abs(number - Number(end.designator))).toBeLessThanOrEqual(1);
            }
        }
        // Dividing the true heading by ten, as the page did up to 2.4.0, would get these wrong.
        expect(runwayLabel(airportById('K74V').runways[0])).toBe('07/25');
        expect(Math.floor(83 / 10)).toBe(8);
        expect(runwayLabel(airportById('KU69').runways[0])).toBe('17/35');
        expect(Math.floor(180 / 10)).toBe(18);
    });

    it('has Duchesne\'s dirt runway as unpaved', () => {
        const duchesne = airportById('KU69');
        expect(duchesne.runways.map(runwayLabel)).toEqual(['17/35', '08/26']);
        expect(duchesne.runways[1]).toMatchObject({ surface: 'dirt', paved: false });
    });
});

describe('finding an airport and a runway end', () => {
    it('reads the airport from the address, and Vernal when it names none or an unknown one', () => {
        expect(airportFromSearch('?airport=k74v').id).toBe('K74V');
        expect(airportFromSearch('?view=industry').id).toBe('KVEL');
        expect(airportFromSearch('?airport=KSLC').id).toBe('KVEL');
        expect(airportById('nope')).toBeNull();
    });

    it('writes the airport into the address, keeping the view, and leaves Vernal out', () => {
        expect(searchWithAirport('?view=industry', 'K4V0')).toBe('?view=industry&airport=K4V0');
        expect(searchWithAirport('?view=industry&airport=K4V0', 'KVEL')).toBe('?view=industry');
        expect(searchWithAirport('', 'KVEL')).toBe('');
    });

    it('names a file\'s true headings by the FAA\'s runway ends, and nothing else', () => {
        const vernal = airportById('KVEL');
        expect(endForHeading(vernal, 179).end.designator).toBe('17');
        expect(endForHeading(vernal, 359).end.designator).toBe('35');
        expect(endForHeading(vernal, 90)).toBeNull();
        // North is 360 in the table and may be 0 in a file.
        expect(endForHeading(airportById('KU69'), 0).end.designator).toBe('35');
        expect(endForHeading(airportById('K74V'), 263).end.designator).toBe('25');
    });

    it('builds each airport\'s crosswind prefix in lower case', () => {
        expect(crosswindPrefix('KVEL')).toBe('forecast_hrrr_kvel_crosswind_');
        expect(crosswindPrefix('K4V0')).toBe('forecast_hrrr_k4v0_crosswind_');
    });
});
