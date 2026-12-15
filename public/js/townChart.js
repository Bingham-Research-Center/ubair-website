// The town chart on /forecast_weather: the chosen place hour by hour, as three panels on one
// time axis read by one pointer (chartStack.js). Temperature, with a dot for each reading the
// place's paired weather station has made since the model run began; wind speed, with arrows
// for its direction; and precipitation per hour. A run reaches the page some three hours
// after it starts, so its first hours can already be checked against what happened: the
// plainest test of a forecast there is.
//
// The forecast is the run the town table reads; the readings come from
// /api/weather-forecast/observed, which gathers them from the ten-minute observation files.
// A town whose station is not in our feed gets the line and a sentence saying so, never a
// made-up dot.
//
// The functions above the "drawing" line are pure and tested.

import { NARROW_PX, drawStack, hourTicks, labelEvery, stackLayout } from './chartStack.js';
import { getCardinalDirection } from './mapUtils.js';
import {
    DISPLAY_UNITS, fromUnits, inUnits, liquidLabel, oneDecimal, temperatureChangeLabel, temperatureLabel, toFahrenheit, toMillimetres, toMph,
    windSpeedLabel, windSpeedShown,
} from './met.js';
import { mountainTime } from './mountainTime.js';
import { fromOlderRun, olderRunName, runSeam } from './runSeam.js';
import { drawAtWidth, svg, svgText, ticksBetween } from './svgKit.js';
import { pageUnits } from './weatherUnits.js';

const MINUTE = 60 * 1000;
// A reading counts for a forecast hour if it was made within this long of it.
const MATCH_WINDOW_MS = 20 * MINUTE;
// An airport reports every five minutes and a road station every ten: drawn as they come, the
// dots run into each other. One reading is drawn per quarter hour, the first made in it.
const DOT_EVERY_MS = 15 * MINUTE;
const MM_PER_INCH = 25.4;
// A hundredth of an inch in the hour is the least anyone would call precipitation.
const WET_INCHES = 0.01;

/** The first reading made in each quarter hour. */
export function thinReadings(readings) {
    const kept = [];
    let lastSlot = null;
    for (const reading of readings) {
        const slot = Math.floor(reading.t / DOT_EVERY_MS);
        if (slot !== lastSlot) kept.push(reading);
        lastSlot = slot;
    }
    return kept;
}

/**
 * The two series for one town, in °F:
 * `{ forecast: [{ t, f }], measured: [{ t, f }], station, nowMs }`.
 *
 * `station` is `{ stid, name }` when the town has a paired station with temperature readings
 * in the feed, otherwise null. Readings later than `now`, outside the hours the run covers, or
 * in a unit met.js does not know, are left out.
 */
export function chartSeries(forecast, townId, observed, now) {
    const town = (forecast?.stations || []).find((candidate) => candidate?.id === townId);
    const times = Array.isArray(forecast?.valid_times) ? forecast.valid_times : [];
    const temps = Array.isArray(town?.forecasts?.temp_2m_c) ? town.forecasts.temp_2m_c : [];
    const unit = forecast?.variables?.temp_2m_c?.units;
    const line = times.map((time, i) => ({ t: Date.parse(time), f: toFahrenheit(temps[i], unit) }))
        .filter((point) => Number.isFinite(point.t) && point.f !== null);

    const paired = observed?.status === 'ok' ? observed.towns?.[townId] : null;
    const readings = paired?.air_temp;
    const measured = (Array.isArray(readings?.points) ? readings.points : [])
        .map(([time, value]) => ({ t: Date.parse(time), f: toFahrenheit(value, readings.units) }))
        // Only readings inside the hours the run covers: there is no forecast to hold an earlier one against.
        .filter((point) => Number.isFinite(point.t) && point.f !== null && point.t <= now
            && line.length > 0 && point.t >= line[0].t && point.t <= line.at(-1).t)
        .sort((a, b) => a.t - b.t);

    return {
        forecast: line,
        measured,
        station: paired && measured.length > 0 ? { stid: String(paired.stid), name: paired.name ? String(paired.name) : String(paired.stid) } : null,
        nowMs: now,
    };
}

/**
 * The forecast hours already past, each beside the reading made nearest to it (within 20
 * minutes): `[{ t, forecastF, measuredF, differenceF }]`, where the difference is forecast
 * minus measured, so positive means the model ran warm. Hours with no reading near them are
 * left out.
 */
export function comparisonRows(series) {
    const rows = [];
    for (const hour of series.forecast) {
        if (hour.t > series.nowMs) continue;
        let nearest = null;
        for (const reading of series.measured) {
            const gap = Math.abs(reading.t - hour.t);
            if (gap <= MATCH_WINDOW_MS && (!nearest || gap < Math.abs(nearest.t - hour.t))) nearest = reading;
        }
        if (nearest) rows.push({ t: hour.t, forecastF: hour.f, measuredF: nearest.f, differenceF: hour.f - nearest.f });
    }
    return rows;
}

/**
 * One sentence on how the run has done so far at this town. It reports the typical miss and
 * its direction over the hours compared, and how many hours that is, so three hours are not
 * read as a verdict on the model.
 */
export function verdictSentence(rows, stationName, units = 'us') {
    if (rows.length === 0) return `No hour of this run can be compared with ${stationName} yet.`;
    const hours = `${rows.length} hour${rows.length === 1 ? '' : 's'}`;
    const mean = rows.reduce((total, row) => total + row.differenceF, 0) / rows.length;
    const worst = Math.max(...rows.map((row) => Math.abs(row.differenceF)));
    if (worst < 1.5) return `Over the ${hours} compared so far, the forecast has matched ${stationName} to within about a degree.`;
    if (Math.abs(mean) < 1.5) {
        return `Over the ${hours} compared so far, the forecast has been within ${temperatureChangeLabel(worst, { units })} of what ${stationName} measured.`;
    }
    return `Over the ${hours} compared so far, the forecast has run about ${temperatureChangeLabel(Math.abs(mean), { units })} `
        + `${mean > 0 ? 'warmer' : 'colder'} than ${stationName} measured.`;
}

/** The forecast hour nearest to a time, for the pointer: an index into `series.forecast`, or -1. */
export function nearestHour(series, t) {
    let best = -1;
    for (let i = 0; i < series.forecast.length; i += 1) {
        if (best < 0 || Math.abs(series.forecast[i].t - t) < Math.abs(series.forecast[best].t - t)) best = i;
    }
    return best;
}

/** "3 AM: forecast 29°F, measured 27°F." for one forecast hour, with the reading nearest it. */
export function hourSentence(series, index, units = 'us') {
    const hour = series.forecast[index];
    if (!hour) return '';
    const when = mountainTime(hour.t, series.nowMs);
    const match = comparisonRows({ ...series, forecast: [hour] })[0];
    const measured = match ? `, measured ${temperatureLabel(match.measuredF, { units })}` : '';
    return `${when}: forecast ${temperatureLabel(hour.f, { units })}${measured}.`;
}

/**
 * Every hour of the run for one place, in display units, for the three panels:
 * `[{ t, tempF, windMph, windDeg, precipIn }]`. A value the file does not carry, or states in
 * a unit met.js does not know, is null, and the hour is kept: a gap is drawn as a gap.
 * `windDeg` is where the wind blows from, and is given only when the file says the direction
 * is measured from true north.
 */
export function stackHours(forecast, townId) {
    const town = (forecast?.stations || []).find((candidate) => candidate?.id === townId);
    const times = Array.isArray(forecast?.valid_times) ? forecast.valid_times : [];
    if (!town?.forecasts) return [];
    const unit = (variable) => forecast?.variables?.[variable]?.units;
    const at = (variable, i) => town.forecasts[variable]?.[i];
    const trueNorth = unit('wind_dir_10m_deg') === 'deg_true';
    return times.map((time, i) => {
        const mm = toMillimetres(at('rainfall_1h_mm', i), unit('rainfall_1h_mm'));
        const degrees = at('wind_dir_10m_deg', i);
        return {
            t: Date.parse(time),
            tempF: toFahrenheit(at('temp_2m_c', i), unit('temp_2m_c')),
            windMph: toMph(at('wind_speed_10m_ms', i), unit('wind_speed_10m_ms')),
            windDeg: trueNorth && Number.isFinite(degrees) ? degrees : null,
            precipIn: mm === null ? null : mm / MM_PER_INCH,
        };
    }).filter((hour) => Number.isFinite(hour.t));
}

/**
 * One hour in words, for the pointer: "3 AM: forecast 29°F, measured 27°F; wind W 6 mph; no
 * precipitation." Whatever the run does not carry for the hour is left out. An hour that
 * comes from the older, longer run (`seam`, runSeam.js) says so. On Metric (`units`): °C, m/s
 * and millimetres first.
 */
export function stackSentence(series, hours, index, seam = null, units = 'us') {
    const hour = hours[index];
    if (!hour) return '';
    const when = mountainTime(hour.t, series.nowMs);
    const parts = [];
    if (hour.tempF !== null) {
        const match = comparisonRows({ ...series, forecast: [{ t: hour.t, f: hour.tempF }] })[0];
        parts.push(`forecast ${temperatureLabel(hour.tempF, { units })}${match ? `, measured ${temperatureLabel(match.measuredF, { units })}` : ''}`);
    }
    if (hour.windMph !== null) {
        parts.push(windSpeedShown(hour.windMph, units) === 0 ? 'calm'
            : `wind ${hour.windDeg === null ? '' : `${getCardinalDirection(hour.windDeg)} `}${windSpeedLabel(hour.windMph, { units })}`);
    }
    if (hour.precipIn !== null) {
        parts.push(hour.precipIn >= WET_INCHES ? `${liquidLabel(hour.precipIn, { units })} of precipitation` : 'no precipitation');
    }
    const older = fromOlderRun(seam, hour.t) ? ` From ${olderRunName(seam, series.nowMs)}.` : '';
    return parts.length ? `${when}: ${parts.join('; ')}.${older}` : `${when}: no forecast for this hour.`;
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

let state = null;   // { forecast, townId, townName, observed }
let redraw = null;

function draw(width) {
    const box = document.getElementById('town-chart');
    const verdict = document.getElementById('town-chart-verdict');
    const readout = document.getElementById('town-chart-readout');
    const legend = document.getElementById('town-chart-legend');
    const tableBox = document.getElementById('town-chart-table');
    if (!box || !state) return;

    const now = Date.now();
    const series = chartSeries(state.forecast, state.townId, state.observed, now);
    const hours = stackHours(state.forecast, state.townId);
    if (series.forecast.length < 2 || hours.length < 2) {
        box.replaceChildren();
        if (verdict) verdict.textContent = 'The run has no temperatures to draw for this place.';
        if (readout) readout.textContent = '';
        if (legend) legend.hidden = true;
        if (tableBox) tableBox.hidden = true;
        return;
    }

    const narrow = width < NARROW_PX;
    const units = pageUnits();
    const unit = DISPLAY_UNITS[units];
    // The panels are drawn in U.S. units. On Metric their ticks sit at round metric numbers and
    // are labelled in metric units: the lines and bars are the same, only the scale beside them changes.
    const roundTicks = (kind, low, high, step) => ticksBetween(inUnits(kind, low, units), inUnits(kind, high, units), step)
        .map((tick) => fromUnits(kind, tick, units));
    const times = hours.map((hour) => hour.t);
    // Where the newest run ends and the older, longer one carries on, if it does.
    const seam = runSeam(state.forecast);
    const frame = stackLayout(width, []);
    const every = labelEvery(times.length, frame.right - frame.left);

    // Temperature: the forecast line, the readings as dots, and the freezing line where it
    // is on the chart: the number most readers are looking for.
    const temps = [...series.forecast, ...series.measured].map((point) => point.f);
    const [tempLow, tempHigh] = [Math.min(...temps) - 1, Math.max(...temps) + 1];
    const tempTicks = units === 'metric'
        ? roundTicks('temp', tempLow, tempHigh, inUnits('tempChange', tempHigh - tempLow, units) <= 12 ? 2 : 5)
        : ticksBetween(tempLow, tempHigh, 5);
    const temperature = {
        title: `Temperature (${unit.temp})`,
        height: narrow ? 140 : 160,
        domain: [tempTicks[0], tempTicks.at(-1)],
        ticks: tempTicks,
        tickLabel: (tick) => `${Math.round(inUnits('temp', tick, units))}°`,
        draw({ group, x, y, left, right }) {
            if (tempTicks[0] < 32 && tempTicks.at(-1) > 32) {
                group.append(
                    svg('line', { class: 'chart-freezing', x1: left, x2: right, y1: y(32), y2: y(32) }),
                    svgText(temperatureLabel(32, { units }), { class: 'chart-tick chart-freezing-label', x: right, y: y(32) - 4, 'text-anchor': 'end' }),
                );
            }
            group.append(svg('polyline', {
                class: 'town-chart-line',
                points: series.forecast.map((point) => `${x(point.t).toFixed(1)},${y(point.f).toFixed(1)}`).join(' '),
            }));
            for (const reading of thinReadings(series.measured)) {
                group.append(svg('circle', { class: 'town-chart-dot', cx: x(reading.t), cy: y(reading.f), r: 4 }));
            }
        },
    };

    // Wind: speed as a line over a faint fill, and under it an arrow for each labelled hour
    // pointing the way the air is moving. The arrows have their own row below zero.
    const windy = hours.filter((hour) => hour.windMph !== null);
    const strongest = Math.max(0, ...windy.map((hour) => inUnits('wind', hour.windMph, units)));
    // The top of the scale, in the units shown: tens of mph, or fives of m/s.
    const windTop = fromUnits('wind', units === 'metric'
        ? Math.max(5, Math.ceil(strongest / 5) * 5)
        : Math.max(10, Math.ceil(strongest / 10) * 10), units);
    const wind = {
        title: `Wind (${unit.wind})`,
        height: narrow ? 84 : 92,
        domain: [-windTop * 0.45, windTop],
        ticks: [0, windTop / 2, windTop],
        tickLabel: (tick) => oneDecimal(inUnits('wind', tick, units)),
        draw({ group, x, y, bottom }) {
            if (windy.length >= 2) {
                const line = windy.map((hour) => `${x(hour.t).toFixed(1)},${y(hour.windMph).toFixed(1)}`).join(' ');
                group.append(
                    svg('polygon', { class: 'town-chart-area', points: `${x(windy[0].t).toFixed(1)},${y(0)} ${line} ${x(windy.at(-1).t).toFixed(1)},${y(0)}` }),
                    svg('polyline', { class: 'town-chart-line', points: line }),
                );
            }
            const row = (y(0) + bottom) / 2;
            hours.forEach((hour, i) => {
                if (i % every !== 0 || hour.windDeg === null || hour.windMph === null || Math.round(hour.windMph) === 0) return;
                // Drawn pointing up, then turned to where the wind is going: the way it comes from, reversed.
                group.append(svg('path', {
                    class: 'town-chart-arrow', d: 'M0,6 L0,-6 M-3.5,-2 L0,-6 L3.5,-2',
                    transform: `translate(${x(hour.t).toFixed(1)},${row.toFixed(1)}) rotate(${(hour.windDeg + 180) % 360})`,
                }));
            });
        },
    };

    // Precipitation: a bar for each hour with any. The run does not say rain or snow.
    const wet = hours.filter((hour) => hour.precipIn !== null && hour.precipIn >= WET_INCHES / 2);
    const wettest = Math.max(0, ...wet.map((hour) => inUnits('liquid', hour.precipIn, units)));
    // The top of the scale, in the units shown: twentieths of an inch, or whole millimetres.
    const precipTop = fromUnits('liquid', units === 'metric'
        ? Math.max(1, Math.ceil(wettest))
        : Math.max(0.05, Math.ceil(wettest * 20) / 20), units);
    const barWidth = Math.max(3, Math.min(14, ((frame.right - frame.left) / (times.length - 1)) * 0.7));
    const precipitation = {
        title: narrow ? `Precipitation per hour (${unit.liquid})`
            : `Precipitation per hour (${units === 'metric' ? 'millimetres' : 'inches'}, liquid equivalent)`,
        height: narrow ? 50 : 56,
        domain: [0, precipTop],
        ticks: [0, precipTop],
        tickLabel: (tick) => (tick === 0 ? '0' : (units === 'metric' ? oneDecimal(inUnits('liquid', tick, units)) : tick.toFixed(2))),
        draw({ group, x, y, left, right, top, bottom }) {
            if (wet.length === 0) {
                const known = hours.some((hour) => hour.precipIn !== null);
                group.append(svgText(known ? 'None in the model for these hours' : 'The run carries no precipitation for this place',
                    { class: 'chart-tick', x: (left + right) / 2, y: (top + bottom) / 2 + 4, 'text-anchor': 'middle' }));
                return;
            }
            for (const hour of wet) {
                group.append(svg('rect', {
                    class: 'town-chart-bar', x: x(hour.t) - barWidth / 2, y: y(hour.precipIn), width: barWidth, height: y(0) - y(hour.precipIn),
                }));
            }
        },
    };

    const idle = 'Point at the chart, or tap it, for one hour.';
    drawStack({
        box,
        width,
        times,
        panels: [temperature, wind, precipitation],
        ticks: hourTicks(times, every),
        nowMs: now,
        className: 'town-chart-svg',
        ariaLabel: `${state.townName}: forecast temperature, wind and precipitation hour by hour`
            + `${series.station ? `, with temperature readings from ${series.station.name}` : ''}`,
        marks: seam ? [{ t: seam.lineMs, label: narrow ? `${mountainTime(seam.initMs, now)} run` : `from ${olderRunName(seam, now)}` }] : [],
        onPoint: (index) => { if (readout) readout.textContent = index === null ? idle : stackSentence(series, hours, index, seam, units); },
    });
    if (readout) readout.textContent = idle;

    const rows = comparisonRows(series);
    if (verdict) {
        verdict.textContent = series.station
            ? verdictSentence(rows, series.station.name, units)
            : 'No weather station in our feed is paired with this place, so there is nothing to hold the forecast against here.';
    }
    if (legend) {
        legend.hidden = false;
        const measured = legend.querySelector('[data-series="measured"]');
        if (measured) {
            measured.hidden = !series.station;
            const text = measured.querySelector('.town-chart-legend-text');
            if (text && series.station) text.textContent = `Measured at ${series.station.name} (${series.station.stid})`;
        }
    }

    // The same numbers as a table, for anyone who would rather read them.
    if (tableBox) {
        tableBox.hidden = rows.length === 0;
        const body = tableBox.querySelector('tbody');
        if (body) {
            body.replaceChildren(...rows.map((row) => {
                const tr = document.createElement('tr');
                const th = document.createElement('th');
                th.scope = 'row';
                th.textContent = mountainTime(row.t, now);
                // The last column is worked out from the two numbers shown, so the row agrees with itself.
                const shown = Math.round(inUnits('temp', row.forecastF, units)) - Math.round(inUnits('temp', row.measuredF, units));
                const cells = [temperatureLabel(row.forecastF, { units }), temperatureLabel(row.measuredF, { units }),
                    shown === 0 ? 'the same' : `${Math.abs(shown)}${unit.temp} ${shown > 0 ? 'too warm' : 'too cold'}`];
                tr.append(th, ...cells.map((text) => {
                    const td = document.createElement('td');
                    td.textContent = text;
                    return td;
                }));
                return tr;
            }));
        }
    }
}

/**
 * Called by townForecast.js whenever the run, the chosen town or the readings change.
 * `observed` is the answer from /api/weather-forecast/observed, or null if it could not be had.
 */
export function showTownChart(forecast, townId, townName, observed) {
    const box = document.getElementById('town-chart');
    if (!box) return;
    if (!forecast || !townId) {
        state = null;
        box.replaceChildren();
        return;
    }
    state = { forecast, townId, townName, observed };
    if (redraw) redraw();
    else redraw = drawAtWidth(box, draw);
}

