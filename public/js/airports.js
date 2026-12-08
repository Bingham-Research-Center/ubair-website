// The airports the aviation page carries, as the FAA publishes them.
//
// Every number here is from the FAA's own data: NASR, the cycle effective 26 Nov 2026 (runway
// ends, true headings, lengths, surfaces, field elevations, weather stations, airspace), checked
// against the Chart Supplement for 29 Oct to 24 Dec 2026. None of it is the site's guess.
//
// Runway numbers are the published ones. They come from the MAGNETIC heading, so they are not
// the true heading divided by ten: Roosevelt's runway lies at 083° true and is 07/25, and
// Duchesne's at 180° true is 17/35. Up to 2.4.0 the page worked the number out from the true
// heading, which happened to be right at Vernal alone.
//
// The weather station of each airport is its id here: the observation feed's stid, the NBM
// bulletins' station and the HRRR crosswind file's `airport` are all "K74V", never "74V".
//
// The functions are pure and tested.

/** The NASR cycle this table was taken from. Runways are renumbered now and then (Vernal's in 2017). */
export const NASR_CYCLE = '2026-11-26';

export const AIRPORTS = Object.freeze([
    {
        id: 'KVEL',
        faa: 'VEL',
        name: 'Vernal Regional',
        town: 'Vernal',
        elevationFt: 5274,
        lat: 40.44292,
        lon: -109.51276,
        weatherStation: 'ASOS',
        airspace: 'a Class E surface area for part of the day (Class G outside its hours)',
        runways: [{
            lengthFt: 7000, widthFt: 100, surface: 'asphalt', paved: true,
            ends: [
                { designator: '17', trueHeading: 179, lat: 40.44568138, lon: -109.51163505 },
                { designator: '35', trueHeading: 359, lat: 40.42647438, lon: -109.51121025 },
            ],
        }],
    },
    {
        id: 'K74V',
        faa: '74V',
        name: 'Roosevelt Municipal',
        town: 'Roosevelt',
        elevationFt: 5176,
        lat: 40.27992,
        lon: -110.04989,
        weatherStation: 'AWOS-3P',
        airspace: 'Class G at the surface',
        runways: [{
            lengthFt: 6501, widthFt: 75, surface: 'asphalt', paved: true,
            ends: [
                { designator: '07', trueHeading: 83, lat: 40.27735269, lon: -110.06293997 },
                { designator: '25', trueHeading: 263, lat: 40.27947411, lon: -110.03981425 },
            ],
        }],
    },
    {
        id: 'K4V0',
        faa: '4V0',
        name: 'Rangely',
        town: 'Rangely, Colorado',
        elevationFt: 5278,
        lat: 40.09558,
        lon: -108.76194,
        weatherStation: 'AWOS-3PT',
        airspace: 'Class G at the surface',
        runways: [{
            lengthFt: 6409, widthFt: 75, surface: 'asphalt', paved: true,
            ends: [
                { designator: '07', trueHeading: 77, lat: 40.09206455, lon: -108.77421997 },
                { designator: '25', trueHeading: 257, lat: 40.09589727, lon: -108.75186783 },
            ],
        }],
    },
    {
        id: 'KU69',
        faa: 'U69',
        name: 'Duchesne Municipal',
        town: 'Duchesne',
        elevationFt: 5831,
        lat: 40.19802,
        lon: -110.38732,
        weatherStation: 'AWOS-3',
        airspace: 'Class G at the surface',
        runways: [
            {
                lengthFt: 5800, widthFt: 60, surface: 'asphalt', paved: true,
                ends: [
                    { designator: '17', trueHeading: 180, lat: 40.20115711, lon: -110.38434547 },
                    { designator: '35', trueHeading: 360, lat: 40.18524019, lon: -110.38436116 },
                ],
            },
            {
                lengthFt: 3091, widthFt: 75, surface: 'dirt', paved: false,
                ends: [
                    { designator: '08', trueHeading: 90, lat: 40.19446588, lon: -110.38490966 },
                    { designator: '26', trueHeading: 270, lat: 40.19444255, lon: -110.37384816 },
                ],
            },
        ],
    },
]);

export const DEFAULT_AIRPORT = 'KVEL';

/** The airport with this id ("k74v" or "K74V"), or null. */
export function airportById(id) {
    const wanted = String(id ?? '').trim().toUpperCase();
    return AIRPORTS.find((airport) => airport.id === wanted) ?? null;
}

/** The airport an address asks for (`?airport=K74V`), or Vernal. */
export function airportFromSearch(search) {
    return airportById(new URLSearchParams(search).get('airport')) ?? airportById(DEFAULT_AIRPORT);
}

/** The address's query with the airport changed, every other parameter kept; Vernal is left out. */
export function searchWithAirport(search, id) {
    const params = new URLSearchParams(search);
    if (!airportById(id) || airportById(id).id === DEFAULT_AIRPORT) params.delete('airport');
    else params.set('airport', airportById(id).id);
    const text = params.toString();
    return text ? `?${text}` : '';
}

/** The upload prefix of an airport's HRRR crosswind file: 'forecast_hrrr_k74v_crosswind_'. */
export const crosswindPrefix = (id) => `forecast_hrrr_${String(id).toLowerCase()}_crosswind_`;

/** '17/35' */
export const runwayLabel = (runway) => runway.ends.map((end) => end.designator).join('/');

/** How far apart two headings are, in degrees, 0 to 180. */
export function headingGap(a, b) {
    const d = Math.abs((((a - b) % 360) + 360) % 360);
    return Math.min(d, 360 - d);
}

/**
 * The published runway end that lies along a true heading (from a forecast file's
 * runway_headings_deg), within 5°; null when no end of this airport does. A file whose headings
 * match no runway end is not drawn under a runway's name.
 */
export function endForHeading(airport, heading) {
    if (!airport || !Number.isFinite(heading)) return null;
    let best = null;
    for (const runway of airport.runways) {
        for (const end of runway.ends) {
            const gap = headingGap(end.trueHeading, heading);
            if (gap <= 5 && (best === null || gap < best.gap)) best = { end, runway, gap };
        }
    }
    return best ? { end: best.end, runway: best.runway } : null;
}
