import fs from 'fs';
import { TYPE_ICONS, TYPE_WORDS, chooseHeightLabels, hillsideView, inSnowLineRange, snowLevelView, snowLineSentence } from '../snowLine.js';

// "Where rain turns to snow": the server's answer turned into rows and words. The server
// decides the range (server/statusLights.js snowLineAt); this module only says and draws it.

const BODY = {
    status: 'ok',
    hours: ['2026-11-20T06:00:00Z', '2026-11-20T07:00:00Z', '2026-11-20T08:00:00Z'],
    places: [
        { name: 'Daniels Summit', elevationFt: 8000, types: ['snow', 'snow', 'dry'] },
        { name: 'Duchesne', elevationFt: 5750, types: ['rain', 'snow', 'dry'] },
        { name: 'Maeser', elevationFt: 5250, types: ['snow', 'mix', null] },
        { name: 'Ouray', elevationFt: 4800, types: ['rain', 'rain', 'dry'] },
    ],
    snowLine: [{ kind: 'zone', lowFt: 5250, highFt: 5750 }, { kind: 'between', lowFt: 5250, highFt: 5750 }, null],
    detail: 'HRRR forecast run at 9 PM.',
};

describe('snowLineSentence', () => {
    test('says each kind of answer as a range between heights, never as one height', () => {
        expect(snowLineSentence({ kind: 'between', lowFt: 5750, highFt: 6700 }))
            .toBe('Snow from about 6,700 ft up; rain or a mix at 5,750 ft and below.');
        expect(snowLineSentence({ kind: 'zone', lowFt: 5250, highFt: 5850 }))
            .toBe('Snow as low as 5,250 ft, and rain or a mix as high as 5,850 ft: both fall in between.');
        expect(snowLineSentence({ kind: 'snow', downToFt: 5200 })).toBe('Snow at every point with precipitation, down to 5,200 ft.');
        expect(snowLineSentence({ kind: 'rain', upToFt: 6000 })).toBe('Rain or a mix at every point with precipitation, up to 6,000 ft. No snow.');
    });

    test('says there is no precipitation when there is no line, and for anything it does not know', () => {
        for (const none of [null, undefined, {}, { kind: 'sideways' }]) {
            expect(snowLineSentence(none)).toBe('No precipitation at any forecast point.');
        }
    });
});

describe('inSnowLineRange', () => {
    test('true for a point between the two heights, ends included', () => {
        const line = { kind: 'zone', lowFt: 5250, highFt: 5850 };
        expect([5250, 5500, 5850].map((ft) => inSnowLineRange(line, ft))).toEqual([true, true, true]);
        expect([5249, 5851, 8000].map((ft) => inSnowLineRange(line, ft))).toEqual([false, false, false]);
        expect(inSnowLineRange({ kind: 'between', lowFt: 5750, highFt: 6700 }, 6000)).toBe(true);
    });

    test('all snow, all rain and no precipitation shade nothing', () => {
        for (const line of [{ kind: 'snow', downToFt: 5200 }, { kind: 'rain', upToFt: 6000 }, null]) {
            expect(inSnowLineRange(line, 5200)).toBe(false);
        }
    });
});

describe('hillsideView', () => {
    const view = hillsideView(BODY);

    test('one row per place, highest first, with its height', () => {
        expect(view.rows.map((row) => row.name)).toEqual(['Daniels Summit', 'Duchesne', 'Maeser', 'Ouray']);
        expect(view.rows.map((row) => row.elevation)).toEqual(['8,000 ft', '5,750 ft', '5,250 ft', '4,800 ft']);
        // The grey bars that drew the slope are gone (2.1.0): the height is printed, and the chart shows it.
        expect(view.rows[0]).not.toHaveProperty('slope');
    });

    test('a column per hour in Mountain time, with the day where it changes', () => {
        // 06Z on 20 Nov is 11 PM on Thursday the 19th; 07Z is midnight on Friday.
        expect(view.columns).toEqual(['Thu 11 PM', 'Fri 12 AM', '1 AM']);
    });

    test('each cell says its type in a word and icons, and whether it is in the hour\'s range', () => {
        expect(view.rows[1].cells[0]).toEqual({ type: 'rain', words: 'Rain', icons: ['fa-cloud-rain'], inRange: true });
        expect(view.rows[0].cells[0]).toEqual({ type: 'snow', words: 'Snow', icons: ['fa-snowflake'], inRange: false });
        expect(view.rows[2].cells[1]).toEqual({ type: 'mix', words: 'Mix', icons: ['fa-cloud-rain', 'fa-snowflake'], inRange: true });
        expect(view.rows[3].cells[2]).toEqual({ type: 'dry', words: 'Dry', icons: [], inRange: false });
        // The model gave Maeser no type in the last hour: the cell says so, and shows nothing.
        expect(view.rows[2].cells[2]).toEqual({ type: null, words: 'No forecast', icons: [], inRange: false });
        expect(Object.keys(TYPE_ICONS)).toEqual(Object.keys(TYPE_WORDS));
    });

    test('one sentence per hour', () => {
        expect(view.sentences).toEqual([
            'Snow as low as 5,250 ft, and rain or a mix as high as 5,750 ft: both fall in between.',
            'Snow from about 5,750 ft up; rain or a mix at 5,250 ft and below.',
            'No precipitation at any forecast point.',
        ]);
    });

    test('null when the forecast is unavailable or lists no places: nothing is drawn', () => {
        expect(hillsideView(null)).toBeNull();
        expect(hillsideView({ status: 'unavailable', hours: [], bands: [], detail: 'x' })).toBeNull();
        expect(hillsideView({ ...BODY, places: [] })).toBeNull();
        expect(hillsideView({ ...BODY, places: undefined })).toBeNull();
        expect(hillsideView({ ...BODY, hours: [] })).toBeNull();
    });

    test('a type it does not know is "No forecast", not a guess', () => {
        const odd = hillsideView({ ...BODY, places: [{ name: 'X', elevationFt: 5000, types: ['hail', 'snow', 'dry'] }] });
        expect(odd.rows[0].cells[0]).toMatchObject({ type: null, words: 'No forecast', icons: [] });
        // And it is not a mark on the chart: only snow, rain and a mix are drawn.
        expect(snowLevelView({ ...BODY, places: [{ name: 'X', elevationFt: 5000, types: ['hail', 'snow', 'dry'] }] }).hours[0].marks).toEqual([]);
    });
});

describe('snowLevelView: height against time', () => {
    const view = snowLevelView(BODY);

    test('an hour per column, in Mountain time, with its sentence', () => {
        expect(view.hours.map((hour) => hour.label)).toEqual(['Thu 11 PM', 'Fri 12 AM', '1 AM']);
        expect(view.hours[0].t).toBe(Date.parse('2026-11-20T06:00:00Z'));
        expect(view.hours[1].sentence).toBe('Snow from about 5,750 ft up; rain or a mix at 5,250 ft and below.');
        expect(view.hours[2].sentence).toBe('No precipitation at any forecast point.');
    });

    test('a mark for each point with snow, rain or a mix in the hour, at its own height', () => {
        expect(view.hours[0].marks).toEqual([
            { elevationFt: 8000, type: 'snow' }, { elevationFt: 5750, type: 'rain' }, { elevationFt: 5250, type: 'snow' }, { elevationFt: 4800, type: 'rain' },
        ]);
        expect(view.hours[1].marks.map((mark) => mark.type)).toEqual(['snow', 'snow', 'mix', 'rain']);
    });

    test('a dry hour is blank: no mark, no fill, no band', () => {
        // 08Z: every point is dry or has no forecast.
        expect(view.hours[2]).toMatchObject({ marks: [], snow: null, liquid: null, band: null });
    });

    test('the fills reach from the lowest to the highest point of their kind, and no further', () => {
        // 07Z: snow at 8,000 and 5,750 ft; a mix at 5,250 and rain at 4,800.
        expect(view.hours[1].snow).toEqual([5750, 8000]);
        expect(view.hours[1].liquid).toEqual([4800, 5250]);
        for (const hour of view.hours) {
            const heights = hour.marks.map((mark) => mark.elevationFt);
            for (const range of [hour.snow, hour.liquid].filter(Boolean)) {
                expect(range[0]).toBeGreaterThanOrEqual(Math.min(...heights));
                expect(range[1]).toBeLessThanOrEqual(Math.max(...heights));
            }
        }
    });

    test('the band is the server\'s range, whether rain and snow are apart or overlap', () => {
        expect(view.hours[0].band).toEqual([5250, 5750]);  // a zone: both fall in between
        expect(view.hours[1].band).toEqual([5250, 5750]);  // between: the line is somewhere in it
    });

    test('all snow or all rain has no band: there is nowhere it turns', () => {
        const all = (type, line) => snowLevelView({
            ...BODY, places: BODY.places.map((place) => ({ ...place, types: [type] })), hours: [BODY.hours[0]], snowLine: [line],
        }).hours[0];
        expect(all('snow', { kind: 'snow', downToFt: 4800 })).toMatchObject({ band: null, snow: [4800, 8000], liquid: null });
        expect(all('rain', { kind: 'rain', upToFt: 8000 })).toMatchObject({ band: null, snow: null, liquid: [4800, 8000] });
    });

    test('a mix counts with rain, as the server counts it', () => {
        expect(view.hours[1].liquid[1]).toBe(5250);
    });

    test('the places and the height range are the road forecast\'s own', () => {
        expect(view.places).toEqual([
            { name: 'Daniels Summit', elevationFt: 8000 }, { name: 'Duchesne', elevationFt: 5750 },
            { name: 'Maeser', elevationFt: 5250 }, { name: 'Ouray', elevationFt: 4800 },
        ]);
        expect([view.lowFt, view.highFt]).toEqual([4800, 8000]);
    });

    test('takes any number of hours', () => {
        const hours = Array.from({ length: 48 }, (_, h) => new Date(Date.parse('2026-11-20T06:00:00Z') + h * 3600000).toISOString());
        const long = snowLevelView({ ...BODY, hours, places: BODY.places.map((place) => ({ ...place, types: hours.map(() => 'snow') })), snowLine: [] });
        expect(long.hours).toHaveLength(48);
        expect(long.hours.at(-1).band).toBeNull();
    });

    test('null when the forecast is unavailable: nothing is drawn', () => {
        for (const none of [null, undefined, {}, { status: 'unavailable', hours: [], places: [] }, { ...BODY, places: [] }]) {
            expect(snowLevelView(none)).toBeNull();
        }
    });
});

describe('chooseHeightLabels', () => {
    const y = (ft) => (9000 - ft) / 20; // a pixel every 20 ft
    const places = [
        { name: 'Indian Canyon Summit', elevationFt: 9090 }, { name: 'Daniels Summit', elevationFt: 8000 }, { name: 'Fruitland', elevationFt: 6700 },
        { name: 'Altamont', elevationFt: 5290 }, { name: 'Vernal (Asphalt Ridge)', elevationFt: 5280 }, { name: 'Vernal', elevationFt: 5280 },
        { name: 'Maeser', elevationFt: 5250 }, { name: 'Roosevelt', elevationFt: 5210 }, { name: 'Ouray', elevationFt: 4800 },
    ];

    test('where several points sit at nearly one height, the best-known is named', () => {
        const named = chooseHeightLabels(places, y).map((place) => place.name);
        expect(named).toEqual(['Indian Canyon Summit', 'Daniels Summit', 'Fruitland', 'Vernal', 'Ouray']);
    });

    test('no two names are closer than the gap asked for', () => {
        for (const gap of [8, 13, 30]) {
            const ys = chooseHeightLabels(places, y, gap).map((place) => y(place.elevationFt));
            expect(ys.every((value, i) => i === 0 || value - ys[i - 1] >= gap)).toBe(true);
        }
    });

    test('with room for all, all are named, highest first', () => {
        const roomy = (ft) => (9000 - ft) * 2;
        const spread = places.filter((place) => !['Vernal (Asphalt Ridge)'].includes(place.name));
        expect(chooseHeightLabels(spread, roomy).map((place) => place.elevationFt)).toEqual([9090, 8000, 6700, 5290, 5280, 5250, 5210, 4800]);
        expect(chooseHeightLabels([], y)).toEqual([]);
    });
});

describe('the module', () => {
    const source = fs.readFileSync(new URL('../snowLine.js', import.meta.url), 'utf8');

    test('draws through the shared stack, with one readout, and fetches nothing', () => {
        expect(source.match(/\bdrawStack\(/g)).toHaveLength(1);
        expect(source).not.toMatch(/\bfetch\(/);
    });

    test('the grey bars are gone, and no colour is held in the script', () => {
        expect(source).not.toMatch(/hillside-step|--slope/);
        expect(source).not.toMatch(/#[0-9a-fA-F]{6}\b|rgba?\(\s*\d|style=["'`]/);
    });
});

describe('heights in metres (issue 552)', () => {
    test('the sentence', () => {
        expect(snowLineSentence({ kind: 'between', lowFt: 5750, highFt: 6700 }, 'metric'))
            .toBe('Snow from about 2,040 m up; rain or a mix at 1,750 m and below.');
        expect(snowLineSentence({ kind: 'snow', downToFt: 4800 }, 'metric')).toBe('Snow at every point with precipitation, down to 1,460 m.');
    });

    test('the table names each point\'s height in metres', () => {
        const body = {
            status: 'ok', hours: ['2026-11-20T06:00:00Z'], snowLine: [null],
            places: [{ name: 'Daniels Summit', elevationFt: 8020, types: ['snow'] }],
        };
        expect(hillsideView(body, 'metric').rows[0].elevation).toBe('2,440 m');
        expect(hillsideView(body).rows[0].elevation).toBe('8,020 ft');
    });
});
