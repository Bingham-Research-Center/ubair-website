import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    DISPLAY_UNITS, elevationLabel, feelsLikeColdF, fromUnits, inUnits, inchesToCentimetres, inchesToMillimetres, liquidLabel, oneDecimal, snowLabel, toFahrenheit, toHectopascals, toInches,
    temperatureChangeLabel, temperatureLabel, toKilometres, toMiles, toMph, toWattsPerSquareMetre, windChillF, windSpeedLabel, windSpeedShown,
} from '../met.js';
import { mountainHour } from '../mountainTime.js';

// Wind chill for the homepage forecast tile and the weather map. The numbers are the National
// Weather Service's own chart (weather.gov/safety/cold-wind-chill-chart).

// John's rule for every page (5 Dec 2026): inches first, the metric amount in brackets, and
// never more than one decimal place for snow.
describe('amounts as the site prints them', () => {
    test('snow: inches, then centimetres, one decimal at most', () => {
        expect(snowLabel(4.6)).toBe('4.6 in (11.7 cm)');
        expect(snowLabel(1)).toBe('1 in (2.5 cm)');
        expect(snowLabel(12.04)).toBe('12 in (30.6 cm)');
        expect(snowLabel(0)).toBe('0 in (0 cm)');
        expect(snowLabel(4.649)).not.toMatch(/\.\d\d/);
    });

    test('liquid keeps hundredths of an inch, then millimetres to one decimal at most', () => {
        expect(liquidLabel(0.05)).toBe('0.05 in (1.3 mm)');
        expect(liquidLabel(0.1)).toBe('0.10 in (2.5 mm)');
        expect(liquidLabel(1)).toBe('1.00 in (25.4 mm)');
        // At one decimal a hundredth of an inch, the least anyone calls precipitation, would read 0.0.
        expect(liquidLabel(0.01)).toBe('0.01 in (0.3 mm)');
    });

    // John, 8 Dec 2026 (issue 552): a reader on Metric gets the metric amount first, and a map
    // that carries the units switch gives one amount alone.
    test('on Metric the order turns round, with the same rounding', () => {
        expect(snowLabel(4.6, { units: 'metric' })).toBe('11.7 cm (4.6 in)');
        expect(liquidLabel(0.05, { units: 'metric' })).toBe('1.3 mm (0.05 in)');
        expect(snowLabel(4.6, { units: 'us' })).toBe('4.6 in (11.7 cm)');
    });

    test('brackets off gives the one amount in the units chosen', () => {
        expect(snowLabel(4.6, { brackets: false })).toBe('4.6 in');
        expect(snowLabel(4.6, { units: 'metric', brackets: false })).toBe('11.7 cm');
        expect(liquidLabel(0.05, { brackets: false })).toBe('0.05 in');
        expect(liquidLabel(0.05, { units: 'metric', brackets: false })).toBe('1.3 mm');
    });

    test('used as a callback, where the second argument is an index, it prints as before', () => {
        expect([4.6, 1].map(snowLabel)).toEqual(['4.6 in (11.7 cm)', '1 in (2.5 cm)']);
        expect(liquidLabel(0.05, null)).toBe('0.05 in (1.3 mm)');
    });

    test('no number, no label', () => {
        for (const none of [null, undefined, NaN, Infinity]) {
            expect(snowLabel(none)).toBeNull();
            expect(liquidLabel(none)).toBeNull();
        }
    });

    test('one decimal, and never a trailing ".0" or a "-0"', () => {
        expect(oneDecimal(2.54)).toBe('2.5');
        expect(oneDecimal(12)).toBe('12');
        expect(oneDecimal(-0.04)).toBe('0');
        expect(inchesToMillimetres(1)).toBeCloseTo(25.4, 6);
        expect(inchesToCentimetres(1)).toBeCloseTo(2.54, 6);
    });
});

describe('windChillF', () => {
    test.each([
        [40, 5, 36], [30, 10, 21], [20, 20, 4], [10, 20, -9], [0, 15, -19], [-10, 30, -39], [-25, 45, -65],
    ])('%i°F in a %i mph wind feels like %i°F', (tempF, windMph, chart) => {
        expect(Math.round(windChillF(tempF, windMph))).toBe(chart);
    });

    test('is not defined above 50°F or under 3 mph: null, never a made-up number', () => {
        expect(windChillF(51, 20)).toBeNull();
        expect(windChillF(20, 2.9)).toBeNull();
        expect(windChillF(50, 3)).not.toBeNull();
        expect(windChillF(null, 10)).toBeNull();
        expect(windChillF(20, undefined)).toBeNull();
        expect(windChillF(NaN, 10)).toBeNull();
    });
});

describe('feelsLikeColdF', () => {
    test('the wind chill where there is one, otherwise the air temperature', () => {
        expect(Math.round(feelsLikeColdF(10, 20))).toBe(-9);
        // A calm night in a cold pool: no wind chill, and the cold is real all the same.
        expect(feelsLikeColdF(-12, 0)).toBe(-12);
        expect(feelsLikeColdF(-12, null)).toBe(-12);
        expect(feelsLikeColdF(70, 25)).toBe(70);
        expect(feelsLikeColdF(null, 10)).toBeNull();
    });
});

describe('mountainHour', () => {
    test('the hour of the day in Mountain time, standard or daylight', () => {
        expect(mountainHour(Date.parse('2026-11-20T07:00:00Z'))).toBe(0);  // MST
        expect(mountainHour(Date.parse('2026-11-20T06:59:00Z'))).toBe(23);
        expect(mountainHour(Date.parse('2026-07-01T18:00:00Z'))).toBe(12); // MDT
    });
});

// Visibility joined the observation feed on 2026-11-21 (brc-tools #76) in statute miles, the
// one variable not sent in SI. The road forecast states kilometres.
describe('toMiles and toKilometres', () => {
    test('the feed\'s own unit passes through', () => {
        expect(toMiles(10, 'Statute miles')).toBe(10);
        expect(toKilometres(10, 'Statute miles')).toBeCloseTo(16.09, 2);
    });

    test('kilometres and metres convert', () => {
        expect(toMiles(16.09344, 'km')).toBeCloseTo(10, 6);
        expect(toMiles(1609.344, 'Meters')).toBeCloseTo(1, 6);
        expect(toKilometres(14.3, 'km')).toBeCloseTo(14.3, 6);
    });

    test('a unit it does not know, or no number, is null rather than a guess', () => {
        expect(toMiles(10, 'nautical miles')).toBeNull();
        expect(toMiles(10, undefined)).toBeNull();
        expect(toMiles(null, 'Statute miles')).toBeNull();
        expect(toKilometres(NaN, 'km')).toBeNull();
    });
});

// #306: one set of converters. A page that carried its own once printed Celsius as °F.
describe('temperature and wind conversions live in met.js', () => {
    test('from the units the feed states, and null for a unit it does not know', () => {
        expect(toFahrenheit(25, 'Celsius')).toBeCloseTo(77, 6);
        expect(toFahrenheit(46.4, 'Fahrenheit')).toBeCloseTo(46.4, 6);
        expect(toMph(4.63, 'm/s')).toBeCloseTo(10.36, 2);
        expect(toMph(10, 'mph')).toBe(10);
        expect(toFahrenheit(25, 'degrees')).toBeNull();
        expect(toMph(null, 'm/s')).toBeNull();
    });

    test('reads the GEFS files\' own spellings: °C, mm, hPa and W/m²', () => {
        // The observation feed writes "Celsius"; Clyfar's GEFS files write the symbol. Until
        // 2.1.0 the symbol was a unit met.js did not know, so every GEFS temperature was null.
        expect(toFahrenheit(0, '°C')).toBe(32);
        expect(toFahrenheit(-10, '°C')).toBeCloseTo(14, 6);
        expect(toInches(25.4, 'mm')).toBeCloseTo(1, 6);
        expect(toInches(10, 'cm')).toBeCloseTo(3.937, 3);
        expect(toHectopascals(1011.1, 'hPa')).toBe(1011.1);
        expect(toHectopascals(101110, 'Pa')).toBeCloseTo(1011.1, 6);
        expect(toWattsPerSquareMetre(412, 'W/m²')).toBe(412);
    });

    test('and still gives null, never a number, for a unit or a value it does not know', () => {
        expect(toFahrenheit(0, 'C')).toBeNull();
        expect(toInches(10, 'furlongs')).toBeNull();
        expect(toInches(null, 'mm')).toBeNull();
        expect(toHectopascals(30.1, 'inHg')).toBeNull();
        expect(toHectopascals(NaN, 'hPa')).toBeNull();
        expect(toWattsPerSquareMetre(412, 'langleys')).toBeNull();
        expect(toWattsPerSquareMetre(undefined, 'W/m²')).toBeNull();
    });

    // roads/UnitsSystem.js is the roads page's U.S. and Metric switch, fed by UDOT in °F.
    // It is the one copy left; this list may shrink and must not grow.
    test('no other script in public/js converts by its own arithmetic', () => {
        const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
        const allowed = new Set(['met.js', 'roads/UnitsSystem.js']);
        const ownArithmetic = /\*\s*9\s*\/\s*5|\*\s*1\.8\b|2\.2369|2\.237|1\.15078/;
        const found = [];
        const walk = (dir) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                if (entry.name === '__tests__') continue;
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) walk(full);
                else if (entry.name.endsWith('.js') && ownArithmetic.test(fs.readFileSync(full, 'utf8'))) {
                    found.push(path.relative(root, full));
                }
            }
        };
        walk(root);
        expect(found.filter((file) => !allowed.has(file))).toEqual([]);
        expect(found).toContain('met.js');
    });
});

// Issue 552, part 2: the weather page holds U.S. units and writes them in the reader's.
describe('the units switch: a U.S. number in the reader\'s units', () => {
    test('Metric is °C, m/s for wind, mm of liquid, cm of snow and metres', () => {
        expect(DISPLAY_UNITS.metric).toEqual({ temp: '°C', wind: 'm/s', liquid: 'mm', snow: 'cm', height: 'm' });
        expect(inUnits('temp', 32, 'metric')).toBeCloseTo(0, 9);
        expect(inUnits('temp', -40, 'metric')).toBeCloseTo(-40, 9);
        expect(inUnits('tempChange', 9, 'metric')).toBeCloseTo(5, 9);
        expect(inUnits('wind', 22.3694, 'metric')).toBeCloseTo(10, 4);
        expect(inUnits('liquid', 1, 'metric')).toBeCloseTo(25.4, 9);
        expect(inUnits('snow', 1, 'metric')).toBeCloseTo(2.54, 9);
        expect(inUnits('height', 1000, 'metric')).toBeCloseTo(304.8, 9);
    });

    test('U.S. is the number itself, and a missing number or an unknown kind is null', () => {
        expect(inUnits('temp', 28.6, 'us')).toBe(28.6);
        expect(inUnits('temp', null, 'metric')).toBeNull();
        expect(inUnits('furlongs', 1, 'metric')).toBeNull();
    });

    test('fromUnits undoes inUnits, for placing a metric tick on a chart drawn in U.S. units', () => {
        for (const kind of ['temp', 'tempChange', 'wind', 'liquid', 'snow', 'height']) {
            expect(fromUnits(kind, inUnits(kind, 37.5, 'metric'), 'metric')).toBeCloseTo(37.5, 9);
        }
        expect(fromUnits('temp', 0, 'metric')).toBeCloseTo(32, 9);
    });

    test('labels, whole degrees and whole speeds, U.S. by default', () => {
        expect([temperatureLabel(28.4), temperatureLabel(28.4, { units: 'metric' }), temperatureLabel(null)]).toEqual(['28°F', '-2°C', null]);
        expect([temperatureChangeLabel(4), temperatureChangeLabel(4, { units: 'metric' })]).toEqual(['4°F', '2°C']);
        expect([windSpeedLabel(12), windSpeedLabel(12, { units: 'metric' })]).toEqual(['12 mph', '5 m/s']);
        // Calm is judged in the unit shown: 1 mph is 0.4 m/s.
        expect([windSpeedShown(1), windSpeedShown(1, 'metric')]).toEqual([1, 0]);
        expect([elevationLabel(5320), elevationLabel(5320, { units: 'metric' }), elevationLabel(null)]).toEqual(['5,320 ft', '1,620 m', null]);
    });
});
