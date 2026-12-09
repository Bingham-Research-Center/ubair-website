// Small meteorology and unit helpers shared by pages that read the observation feed.
//
// The feed is raw SI (Celsius, m/s, Pascals) and api.js deliberately does not convert it, so
// each page converts at display time from the units the feed states. These converters accept
// only units they recognise and return null otherwise: a page then shows "--" rather than a
// confidently wrong number, which is how the sports page once showed a 19 °F wind chill on a
// 77 °F day. Pure functions only; importing this module has no side effects.

export function toCelsius(value, unit) {
    if (!Number.isFinite(value)) return null;
    // The observation feed spells it out; the GEFS files write the symbol.
    if (unit === 'Celsius' || unit === '°C') return value;
    if (unit === 'Fahrenheit') return ((value - 32) * 5) / 9;
    if (unit === 'Kelvin') return value - 273.15;
    return null;
}

export function toFahrenheit(value, unit) {
    const c = toCelsius(value, unit);
    return c === null ? null : (c * 9) / 5 + 32;
}

export function toMph(value, unit) {
    if (!Number.isFinite(value)) return null;
    if (unit === 'm/s') return value * 2.23694;
    if (unit === 'mph') return value;
    if (unit === 'knots' || unit === 'kt') return value * 1.15078;
    return null;
}

export function toMetresPerSecond(value, unit) {
    const mph = toMph(value, unit);
    return mph === null ? null : mph / 2.23694;
}

export function toMillimetres(value, unit) {
    if (!Number.isFinite(value)) return null;
    if (unit === 'Millimeters' || unit === 'mm') return value;
    if (unit === 'Centimeters' || unit === 'cm') return value * 10;
    if (unit === 'Meters' || unit === 'm') return value * 1000;
    if (unit === 'Inches' || unit === 'in') return value * 25.4;
    return null;
}

// ── Amounts as the site prints them ───────────────────────────────────────────────────────
// John's rules, for every page. 5 Dec 2026: inches first, the metric amount in brackets, and
// never more than one decimal place for snow. Liquid keeps hundredths of an inch, as the
// Weather Service reports it: at one decimal nearly every hourly amount would read "0.0".
// 8 Dec 2026 (issue 552): where a reader has chosen Metric the order turns round,
// "11.7 cm (4.6 in)"; and the bracketed amount is left off on a map that carries the units
// switch, and in a sentence that would hold two or more bracketed amounts.

const MM_PER_INCH = 25.4;
/** A number to at most one decimal place: "4.6", "12", never "12.0". */
export const oneDecimal = (value) => value.toFixed(1).replace(/\.0$/, '').replace(/^-0$/, '0');

// `units` is 'us' (the default) or 'metric': that amount comes first. `brackets: false`
// gives it alone.
function amountLabel(us, metric, { units = 'us', brackets = true } = {}) {
    const [first, second] = units === 'metric' ? [metric, us] : [us, metric];
    return brackets ? `${first} (${second})` : first;
}

/** Rain, or snow as melted water, from inches: "0.05 in (1.3 mm)". Null for no number. */
export function liquidLabel(inches, options) {
    if (!Number.isFinite(inches)) return null;
    return amountLabel(`${inches.toFixed(2)} in`, `${oneDecimal(inches * MM_PER_INCH)} mm`, options ?? undefined);
}

/** Snow depth or snowfall, from inches: "4.6 in (11.7 cm)". Null for no number. */
export function snowLabel(inches, options) {
    if (!Number.isFinite(inches)) return null;
    return amountLabel(`${oneDecimal(inches)} in`, `${oneDecimal((inches * MM_PER_INCH) / 10)} cm`, options ?? undefined);
}

export const inchesToMillimetres = (inches) => inches * MM_PER_INCH;
export const inchesToCentimetres = (inches) => (inches * MM_PER_INCH) / 10;

// ── The units switch, for pages that hold their numbers in U.S. units ─────────────────────
// The weather page works in °F, mph, inches and feet, as it always has, and turns a number into
// the reader's choice only when it is written or drawn (issue 552, part 2). On Metric: °C, m/s
// for wind (John, 9 Dec 2026: km/h is for road things only), millimetres of liquid,
// centimetres of snow and metres of height.

const METRES_PER_FOOT = 0.3048;

/** The unit each kind of number is shown in, for 'us' and 'metric'. */
export const DISPLAY_UNITS = Object.freeze({
    us: Object.freeze({ temp: '°F', wind: 'mph', liquid: 'in', snow: 'in', height: 'ft' }),
    metric: Object.freeze({ temp: '°C', wind: 'm/s', liquid: 'mm', snow: 'cm', height: 'm' }),
});

/**
 * A number held in U.S. units, in the reader's: `kind` is 'temp' (°F), 'tempChange' (a
 * difference of °F, scaled but not shifted), 'wind' (mph), 'liquid' or 'snow' (inches) or
 * 'height' (feet). Unchanged for 'us'. Null for no number or a kind it does not know.
 */
export function inUnits(kind, value, units) {
    if (!Number.isFinite(value)) return null;
    if (units !== 'metric') return value;
    switch (kind) {
        case 'temp': return toCelsius(value, 'Fahrenheit');
        case 'tempChange': return (value * 5) / 9;
        case 'wind': return toMetresPerSecond(value, 'mph');
        case 'liquid': return value * MM_PER_INCH;
        case 'snow': return (value * MM_PER_INCH) / 10;
        case 'height': return value * METRES_PER_FOOT;
        default: return null;
    }
}

/** The other way: a number in the reader's units, back in U.S. units. Places a metric tick on a chart drawn in U.S. units. */
export function fromUnits(kind, value, units) {
    if (!Number.isFinite(value)) return null;
    if (units !== 'metric') return value;
    switch (kind) {
        case 'temp': return toFahrenheit(value, 'Celsius');
        case 'tempChange': return (value * 9) / 5;
        case 'wind': return toMph(value, 'm/s');
        case 'liquid': return value / MM_PER_INCH;
        case 'snow': return (value * 10) / MM_PER_INCH;
        case 'height': return value / METRES_PER_FOOT;
        default: return null;
    }
}

/** A temperature from °F, in whole degrees: "28°F", or "-2°C" on Metric. Null for no number. */
export function temperatureLabel(tempF, { units = 'us' } = {}) {
    const value = inUnits('temp', tempF, units);
    return value === null ? null : `${Math.round(value)}${DISPLAY_UNITS[units === 'metric' ? 'metric' : 'us'].temp}`;
}

/** A difference of temperature from °F: "3°F", or "2°C" on Metric (5/9 of it, not shifted). */
export function temperatureChangeLabel(changeF, { units = 'us' } = {}) {
    const value = inUnits('tempChange', changeF, units);
    return value === null ? null : `${Math.round(value)}${DISPLAY_UNITS[units === 'metric' ? 'metric' : 'us'].temp}`;
}

/** A wind speed from mph, whole: "12 mph", or "5 m/s" on Metric. Null for no number. */
export function windSpeedLabel(mph, { units = 'us' } = {}) {
    const value = inUnits('wind', mph, units);
    return value === null ? null : `${Math.round(value)} ${DISPLAY_UNITS[units === 'metric' ? 'metric' : 'us'].wind}`;
}

/** The wind speed as it will be written, rounded: 0 is "calm" in either unit. */
export const windSpeedShown = (mph, units = 'us') => {
    const value = inUnits('wind', mph, units);
    return value === null ? null : Math.round(value);
};

/** A height above sea level from feet: "5,320 ft", or "1,620 m" (to the ten) on Metric. */
export function elevationLabel(feet, { units = 'us' } = {}) {
    if (!Number.isFinite(feet)) return null;
    if (units !== 'metric') return `${Math.round(feet).toLocaleString('en-US')} ft`;
    return `${(Math.round((feet * METRES_PER_FOOT) / 10) * 10).toLocaleString('en-US')} m`;
}

/** A depth or an amount in inches, from any length toMillimetres knows. */
export function toInches(value, unit) {
    const mm = toMillimetres(value, unit);
    return mm === null ? null : mm / 25.4;
}

/** Pressure in hectopascals (the same number as millibars). */
export function toHectopascals(value, unit) {
    if (!Number.isFinite(value)) return null;
    if (unit === 'hPa' || unit === 'mb' || unit === 'Millibars') return value;
    if (unit === 'Pa' || unit === 'Pascals') return value / 100;
    return null;
}

/** Sunshine reaching the ground, in watts per square metre: accepted as stated, never converted. */
export function toWattsPerSquareMetre(value, unit) {
    if (!Number.isFinite(value)) return null;
    return unit === 'W/m²' || unit === 'W/m2' || unit === 'W/m**2' ? value : null;
}

// Visibility. The observation feed states it in statute miles (brc-tools #76, 2026-11-21), the
// one variable it does not send in SI; the road forecast states kilometres.
export function toMiles(value, unit) {
    if (!Number.isFinite(value)) return null;
    if (unit === 'Statute miles' || unit === 'miles' || unit === 'mi') return value;
    if (unit === 'Kilometers' || unit === 'km') return value / 1.609344;
    if (unit === 'Meters' || unit === 'm') return value / 1609.344;
    return null;
}

export function toKilometres(value, unit) {
    const miles = toMiles(value, unit);
    return miles === null ? null : miles * 1.609344;
}

// ── Aviation units ────────────────────────────────────────────────────────────────────────
// METARs and TAFs give wind in knots, cloud heights in feet above ground and visibility in
// statute miles. The aviation page's switch says "U.S. Aviation" and "Metric" (John, 8 Dec
// 2026, the one exception to the "U.S." wording): U.S. Aviation is those units, Metric is m/s,
// metres and kilometres. The site's rule on brackets holds: both amounts, the chosen one first,
// and one amount alone in a sentence that would hold several.

const KNOTS_PER_UNIT = {
    'kt': 1, 'kts': 1, 'knot': 1, 'knots': 1,
    'm/s': 1.943844, 'meters/second': 1.943844, 'm s-1': 1.943844,
    'mph': 0.868976, 'miles/hour': 0.868976,
    'km/h': 0.539957, 'kph': 0.539957,
};
const FEET_PER_METRE = 1 / 0.3048;

/** A speed in knots. Null for a unit it does not know, rather than a guess. */
export function toKnots(value, unit) {
    if (!Number.isFinite(value)) return null;
    const factor = KNOTS_PER_UNIT[String(unit ?? '').trim().toLowerCase()];
    return factor === undefined ? null : value * factor;
}

/** A height in feet: the feed states cloud ceilings in metres ("Meters"). */
export function toFeet(value, unit) {
    if (!Number.isFinite(value)) return null;
    if (unit === 'Feet' || unit === 'feet' || unit === 'ft') return value;
    if (unit === 'Meters' || unit === 'meters' || unit === 'm') return value * FEET_PER_METRE;
    return null;
}

const thousands = (n) => Math.round(n).toLocaleString('en-US');

/** A ceiling or other height above ground, from feet: "2,900 ft (880 m)". Null for no number. */
export function heightLabel(feet, options) {
    if (!Number.isFinite(feet)) return null;
    const metres = feet / FEET_PER_METRE;
    return amountLabel(`${thousands(Math.round(feet / 100) * 100)} ft`, `${thousands(Math.round(metres / 10) * 10)} m`, options ?? undefined);
}

// Statute miles as a METAR writes them below 3: quarters and halves, not decimals.
const FRACTIONS = { 0.25: '1/4', 0.5: '1/2', 0.75: '3/4' };
function milesText(sm) {
    const whole = Math.floor(sm);
    const part = Math.round((sm - whole) * 4) / 4;
    if (sm < 3 && FRACTIONS[part] && Math.abs(sm - whole - part) < 0.01) return whole ? `${whole} ${FRACTIONS[part]}` : FRACTIONS[part];
    return oneDecimal(sm);
}

/**
 * Visibility, from statute miles: "10 SM (16 km)", "1/2 SM (800 m)". Under 5 km the metric
 * amount is in metres, to the hundred, as ICAO reports it. `atLeast` writes "10+ SM" for a
 * report of "10 or more"; `below` writes "<1/4 SM" for a report of less (M1/4SM).
 */
export function visibilityLabel(miles, { atLeast = false, below = false, ...options } = {}) {
    if (!Number.isFinite(miles)) return null;
    const km = miles * 1.609344;
    const plus = atLeast ? '+' : '';
    const less = below ? '<' : '';
    const metric = km < 5 ? `${thousands(Math.round(km * 10) * 100)} m` : `${oneDecimal(Math.round(km * 10) / 10)} km`;
    return amountLabel(`${less}${milesText(miles)}${plus} SM`, `${less}${metric}${plus}`, options);
}

/** A wind or a wind component, from knots: "12 kt (6 m/s)". Null for no number. */
export function knotsLabel(knots, options) {
    if (!Number.isFinite(knots)) return null;
    return amountLabel(`${Math.round(knots)} kt`, `${Math.round(knots / 1.943844)} m/s`, options ?? undefined);
}

/**
 * Relative humidity from temperature and dew point, via the Magnus formula.
 *
 * The feed carries no relative_humidity at all, but it does carry dew point: the temperature
 * the air would have to cool to before water condenses out, so a direct measure of the water
 * actually present. `es` is the most water this air could hold at its temperature; `e` is how
 * much is really there. RH is the ratio of the two.
 */
export function relativeHumidityFromDewPoint(tempC, dewPointC) {
    if (!Number.isFinite(tempC) || !Number.isFinite(dewPointC)) return null;
    const saturationPressure = (t) => 6.112 * Math.exp((17.67 * t) / (t + 243.5));
    const rh = (100 * saturationPressure(dewPointC)) / saturationPressure(tempC);
    return Math.min(100, Math.max(0, rh));
}

/**
 * Wind chill in °F, by the National Weather Service formula (2001).
 *
 * The formula is defined only at or below 50 °F with a wind of at least 3 mph. Outside that
 * range this returns null: there is no wind chill to report, and a caller that wants a
 * "feels like" number falls back to the air temperature itself (`feelsLikeColdF`).
 */
export function windChillF(tempF, windMph) {
    if (!Number.isFinite(tempF) || !Number.isFinite(windMph)) return null;
    if (tempF > 50 || windMph < 3) return null;
    const v = windMph ** 0.16;
    return 35.74 + 0.6215 * tempF - 35.75 * v + 0.4275 * tempF * v;
}

/**
 * How cold it feels, in °F: the wind chill where one is defined, otherwise the air temperature.
 * A calm night in a Basin cold pool is cold without any wind, and must not read as "no value".
 * Null only when the temperature itself is unknown.
 */
export function feelsLikeColdF(tempF, windMph) {
    if (!Number.isFinite(tempF)) return null;
    return windChillF(tempF, windMph) ?? tempF;
}
