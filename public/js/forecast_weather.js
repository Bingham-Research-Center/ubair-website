// Weather forecast page: the forecast map. It draws HRRR; in the Forecasters view its run picker
// also offers RRFS's runs, once a file of RRFS is on the box (mapRuns.js). The hazards pane and
// the town forecasts above it are weatherHazards.js and townForecast.js, the GEFS charts are
// gefsCharts.js, and which sections a view shows is weatherViews.js.
//
// Nothing here loads until it is wanted. The map's model run is 1.5 MB (about 145 KB on the
// wire), so it is fetched when the reader scrolls to the map, which is only on the Industry
// and Forecasters views: a hidden section is never "near", so the Public view never asks for
// it. Times are Mountain time, with the model's own UTC hour beside a run.
//
// The map draws one layer as colour bands, like a contour map, with a time slider under it.
// What a layer is and how it is worked out is mapLayers.js; this file fetches, draws and
// listens. Every layer is computed here in the browser from the run already downloaded, so
// changing layer or hour asks the server for nothing.

import { runningTotalForHour, sliceFieldForHour } from './hrrrFields.js';
import {
    DEFAULT_LAYER,
    availableLayers,
    fitGrid,
    formatValue,
    layerByKey,
    layerGroups,
    layerNote,
    layerValues,
    legendBands,
    rasterise,
    scaleFor,
    valueAt,
} from './mapLayers.js';
import { liquidLabel, snowLabel, temperatureLabel, toMph, windSpeedLabel } from './met.js';
import { bandRgb, cssRgb, tokenRgb } from './themeColours.js';
import { firstHourFromNow, modelRunLabel, mountainTime } from './mountainTime.js';
import { MAP_MODELS, indexRuns, latestRun, lengthNote, modelName, pickerRuns, runModel } from './mapRuns.js';
import { onUnitsChange, pageUnits } from './weatherUnits.js';
import { whenNear } from './whenNear.js';

const API_FORECASTS = '/api/static/forecasts';

// Unit conversion helpers for the notes under the map. The run stays in SI.
const mmToIn = mm => mm / 25.4;
// NaN, as before, for a speed that is not a number: the callers format what they are given.
const msToMph = (ms) => toMph(ms, 'm/s') ?? NaN;

// The picture of a field: this many pixels per grid step, at this opacity (0 to 255) so the
// greyed basemap's roads and names show through it.
const RASTER_FACTOR = 12;
const RASTER_ALPHA = 200;
// The thin line along each band edge: the page's text colour, mostly see-through.
const EDGE_ALPHA = 90;
// One forecast hour per step while playing; slower on a wall screen (?kiosk=1).
const PLAY_MS = 900;
const KIOSK_PLAY_MS = 5000;

let weatherMap;
let fieldOverlay;
let windLayerGroup;

const surfaceState = {
    cache: new Map(),
    runs: [],           // the picker's runs: HRRR's, then any of RRFS's (mapRuns.js)
    hrrrRuns: [],
    rrfsAsked: false,   // RRFS is asked for once, in the Forecasters view
    selectedRunIndex: 0,
    payload: null,
    fit: null,          // where this run's grid sits on the map (mapLayers.fitGrid)
    layerKey: DEFAULT_LAYER,
    lastOfGroup: {},    // the layer last shown under each of the picker's buttons
    values: [],         // the field on the map now, in the layer's display units
    units: 'us',        // the units those values are in (weatherUnits.js)
    hourIndex: 0,
    fromHour: 0,        // the hour under way: earlier hours of the run are history
    showWind: true,
    playTimer: null,
    playMs: PLAY_MS
};

let mapStarted = false;
async function startMap() {
    if (mapStarted) return;
    mapStarted = true;
    setupWeatherMap();
    await initializeSurfaceForecasts();
}

document.addEventListener('DOMContentLoaded', function() {
    whenNear(document.getElementById('weather-map-section'), startMap);
});

// A change of view (weatherViews.js) shows or hides the map's section.
document.addEventListener('weatherview', (event) => {
    const section = document.getElementById('weather-map-section');
    if (!section || !weatherMap) return;
    if (section.hidden) {
        stopPlaying();
        return;
    }
    // Leaflet measured its box while it was hidden, or not at all: measure it again.
    weatherMap.invalidateSize();
    // Only the Forecasters view offers older runs; anywhere else the map shows the newest.
    if (event.detail?.view !== 'forecasters' && surfaceState.selectedRunIndex !== 0) {
        const runSelect = document.getElementById('forecast-run');
        if (runSelect) runSelect.value = '0';
        selectSurfaceRun(0);
    }
    if (event.detail?.view === 'forecasters') addRrfsRuns();
});

const viewNow = () => document.getElementById('weather-view-panel')?.dataset.view;
const selectedRun = () => surfaceState.runs[surfaceState.selectedRunIndex];
const selectedModel = () => runModel(surfaceState.payload, selectedRun());

// The reader's units changed (weatherUnits.js): the bands, the key, the readout and the notes
// are drawn again from the run already in hand.
onUnitsChange(() => {
    if (surfaceState.payload && weatherMap && surfaceState.fit) renderSurfaceForecast();
});

// For a wall screen: ?kiosk=1 starts the map playing by itself, slowly, once it has loaded.
const kioskRequested = () => new URLSearchParams(window.location.search).get('kiosk') === '1';

// ============================================
// MAP SETUP
// ============================================

function setupWeatherMap() {
    const mapElement = document.getElementById('weather-map');
    if (!mapElement) return;

    // Quarter zoom steps let the map fit the Basin to its box instead of stopping a whole
    // zoom level short of it.
    weatherMap = L.map('weather-map', {
        zoomControl: true,
        preferCanvas: true,
        zoomSnap: 0.25
    }).setView([40.3033, -110.0153], 9);

    fieldOverlay = createFieldOverlay().addTo(weatherMap);
    windLayerGroup = L.layerGroup().addTo(weatherMap);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 15,
        attribution: '© OpenStreetMap contributors'
    }).addTo(weatherMap);

    // The value under the pointer, or under a tap.
    weatherMap.on('mousemove click', (event) => updateReadout(event.latlng));
    weatherMap.on('mouseout', () => updateReadout(null));
    weatherMap.on('zoomend', redrawWindVectors);
}

/**
 * A Leaflet layer that shows one picture (a canvas) stretched over the model grid.
 *
 * The grid is turned a few degrees from north, so the picture is a parallelogram on the map,
 * not an upright rectangle, and Leaflet's own image overlay cannot place it. This one sets a
 * CSS transform from three of the picture's corners. Panning and zooming then cost nothing:
 * the browser moves the picture; only a change of layer or hour redraws it.
 */
function createFieldOverlay() {
    const FieldOverlay = L.Layer.extend({
        onAdd(map) {
            this._canvas = L.DomUtil.create('canvas', 'field-raster leaflet-zoom-animated');
            this._canvas.width = 0;
            this._canvas.height = 0;
            map.getPane('overlayPane').appendChild(this._canvas);
            map.on('viewreset zoomend moveend resize', this._place, this);
            map.on('zoomanim', this._animate, this);
            this._place();
        },

        onRemove(map) {
            map.off('viewreset zoomend moveend resize', this._place, this);
            map.off('zoomanim', this._animate, this);
            this._canvas.remove();
        },

        /** Show `picture` ({ width, height, data }) with its corners at the three positions given. */
        setPicture(picture, corners) {
            this._canvas.width = picture.width;
            this._canvas.height = picture.height;
            this._canvas.getContext('2d').putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
            this._corners = corners;
            this._canvas.hidden = false;
            this._place();
        },

        clear() {
            this._corners = null;
            if (this._canvas) this._canvas.hidden = true;
        },

        // Pixel centres sit on grid points: the first and last pixel of a row are the grid's
        // first and last columns. `point` turns a [lat, lon] into a position in the map's layer.
        _transform(point) {
            const { width, height } = this._canvas;
            if (!this._corners || width < 2 || height < 2) return '';
            const topLeft = point(this._corners.topLeft);
            const topRight = point(this._corners.topRight);
            const bottomLeft = point(this._corners.bottomLeft);
            const a = (topRight.x - topLeft.x) / (width - 1);
            const b = (topRight.y - topLeft.y) / (width - 1);
            const c = (bottomLeft.x - topLeft.x) / (height - 1);
            const d = (bottomLeft.y - topLeft.y) / (height - 1);
            return `matrix(${a}, ${b}, ${c}, ${d}, ${topLeft.x - (a + c) / 2}, ${topLeft.y - (b + d) / 2})`;
        },

        _place() {
            if (!this._map || !this._canvas) return;
            this._canvas.style.transform = this._transform((position) => this._map.latLngToLayerPoint(position));
        },

        _animate(event) {
            if (!this._map || !this._canvas) return;
            this._canvas.style.transform = this._transform(
                (position) => this._map._latLngToNewLayerPoint(L.latLng(position), event.zoom, event.center));
        }
    });
    return new FieldOverlay();
}

// ============================================
// HRRR SURFACE FORECASTS
// ============================================

async function initializeSurfaceForecasts() {
    setForecastStatus('Loading the newest HRRR run…');
    setupSurfaceControls();

    try {
        surfaceState.runs = await fetchSurfaceRunIndex();
        surfaceState.hrrrRuns = surfaceState.runs;
        if (!surfaceState.runs.length) {
            setForecastStatus('No HRRR surface layer files are available yet.');
            renderNoSurfaceData('No HRRR surface layers available yet');
            return;
        }

        populateRunSelector(surfaceState.runs);
        await selectSurfaceRun(0);
        if (viewNow() === 'forecasters') addRrfsRuns();
        if (kioskRequested()) {
            surfaceState.playMs = KIOSK_PLAY_MS;
            startPlaying();
        }
    } catch (error) {
        console.error('Error initializing HRRR surface layers:', error);
        setForecastStatus('Unable to load HRRR surface layers right now.');
        renderNoSurfaceData('Unable to load HRRR surface layer data');
    }
}

function setupSurfaceControls() {
    const runSelect = document.getElementById('forecast-run');
    if (runSelect) {
        runSelect.addEventListener('change', async (event) => {
            const index = parseInt(event.target.value, 10);
            try {
                await selectSurfaceRun(index);
            } catch (error) {
                console.error('Error loading a model run:', error);
                // A run the reader has already left: the map keeps the run it shows.
                if (surfaceState.selectedRunIndex !== index) return;
                surfaceState.payload = null;
                renderNoSurfaceData(`This ${modelName(surfaceState.runs[index]?.model)} run could not be loaded`);
            }
        });
    }

    const hourSlider = document.getElementById('forecast-hour');
    if (hourSlider) {
        // Dragging the slider is the reader taking over: stop playing.
        hourSlider.addEventListener('input', (event) => {
            stopPlaying();
            surfaceState.hourIndex = parseInt(event.target.value, 10);
            renderSurfaceForecast();
        });
    }

    const playButton = document.getElementById('forecast-play');
    if (playButton) {
        playButton.addEventListener('click', () => (surfaceState.playTimer ? stopPlaying() : startPlaying()));
    }

    const windToggle = document.getElementById('wind-toggle');
    if (windToggle) {
        windToggle.addEventListener('change', (event) => {
            surfaceState.showWind = event.target.checked;
            renderSurfaceForecast();
        });
    }
}

async function fetchSurfaceRunIndex() {
    const { index, prefix } = MAP_MODELS.hrrr;
    const indexResponse = await fetch(`${API_FORECASTS}/${index}`);
    if (indexResponse.ok) {
        return indexRuns(await indexResponse.json(), 'hrrr');
    }

    // No index file: ask for the newest run by name, not for the whole directory's listing.
    const latestResponse = await fetch(`/api/latest/forecasts?prefix=${prefix}`);
    if (!latestResponse.ok) return [];
    return latestRun((await latestResponse.json())?.filename, 'hrrr');
}

// RRFS beside HRRR, in the Forecasters view only. It is asked for once, when that view is open
// and the map has its HRRR runs. The newest file by name comes first: that answers 200 with no
// file, where asking for an index that is not there would put a 404 in the reader's console on
// every box without RRFS. A failure leaves the picker as it was: HRRR's runs alone.
async function addRrfsRuns() {
    if (surfaceState.rrfsAsked || !surfaceState.hrrrRuns.length) return;
    surfaceState.rrfsAsked = true;
    try {
        const { index, prefix } = MAP_MODELS.rrfs;
        const latestResponse = await fetch(`/api/latest/forecasts?prefix=${prefix}`);
        if (!latestResponse.ok) return;
        const newest = latestRun((await latestResponse.json())?.filename, 'rrfs');
        if (!newest.length) return;
        const indexResponse = await fetch(`${API_FORECASTS}/${index}`);
        const listed = indexResponse.ok ? indexRuns(await indexResponse.json(), 'rrfs') : [];
        surfaceState.runs = pickerRuns(surfaceState.hrrrRuns, listed.length ? listed : newest);
        populateRunSelector(surfaceState.runs, surfaceState.selectedRunIndex);
    } catch (error) {
        console.warn('RRFS runs are not offered:', error);
    }
}

function populateRunSelector(runs, selected = 0) {
    const runSelect = document.getElementById('forecast-run');
    if (!runSelect) return;

    const option = (run, index) => {
        const el = document.createElement('option');
        el.value = String(index);
        el.textContent = `${modelName(run.model)} ${run.init_time ? formatRun(run.init_time) : nameToRunLabel(run.filename)}${lengthNote(run)}`;
        return el;
    };
    const models = [...new Set(runs.map((run) => run.model))];
    if (models.length < 2) {
        runSelect.replaceChildren(...runs.map(option));
    } else {
        // Two models: a group each, so a run is never read as the other model's.
        runSelect.replaceChildren(...models.map((model) => {
            const group = document.createElement('optgroup');
            group.label = modelName(model);
            runs.forEach((run, index) => { if (run.model === model) group.append(option(run, index)); });
            return group;
        }));
    }
    runSelect.value = String(selected);
}

async function selectSurfaceRun(index) {
    const run = surfaceState.runs[index];
    if (!run) return;

    surfaceState.selectedRunIndex = index;
    const payload = await fetchSurfacePayload(run.filename);
    // A file can take seconds to arrive (an RRFS run to hour 84 is 4.8 MB). If the reader has
    // picked another run by then, or left the Forecasters view, this one is not drawn: it would
    // sit on the map under another run's name, and could show RRFS where it is not offered.
    if (surfaceState.selectedRunIndex !== index) return;
    surfaceState.payload = payload;
    surfaceState.fit = fitGrid(surfaceState.payload.grid);
    // A run reaches the page hours after it starts: open on the hour under way, not on hour 0.
    surfaceState.hourIndex = firstHourFromNow(surfaceState.payload.valid_times, Date.now());
    surfaceState.fromHour = surfaceState.hourIndex;

    populateLayerSelector(surfaceState.payload);
    setupHourSlider(surfaceState.payload);
    renderSurfaceForecast();
}

async function fetchSurfacePayload(filename) {
    if (surfaceState.cache.has(filename)) {
        return surfaceState.cache.get(filename);
    }

    const response = await fetch(`${API_FORECASTS}/${filename}`);
    if (!response.ok) {
        throw new Error(`Failed to load ${filename}`);
    }

    const payload = await response.json();
    surfaceState.cache.set(filename, payload);
    return payload;
}

// The picker: a button for each kind of layer this run can show (temperature, wind, rain,
// snow), and under it the layers of the kind chosen, where there is more than one. A layer
// whose field the producer has not sent is simply not there; when the field arrives, so does
// the layer.
function populateLayerSelector(payload) {
    const groupRow = document.getElementById('weather-layer-groups');
    const variantRow = document.getElementById('weather-layer-variants');
    if (!groupRow || !variantRow) return;

    const layers = availableLayers(payload);
    if (!layers.some(layer => layer.key === surfaceState.layerKey)) {
        surfaceState.layerKey = layers.some(layer => layer.key === DEFAULT_LAYER) ? DEFAULT_LAYER : layers[0]?.key;
    }
    const groups = layerGroups(layers);
    const current = groups.find(group => group.layers.some(layer => layer.key === surfaceState.layerKey));
    const button = (text, pressed, key) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'layer-button';
        el.textContent = text;
        el.setAttribute('aria-pressed', String(pressed));
        el.addEventListener('click', () => {
            if (surfaceState.layerKey === key) return;
            surfaceState.layerKey = key;
            populateLayerSelector(surfaceState.payload);
            renderSurfaceForecast();
        });
        return el;
    };
    // A kind's button shows the layer last seen of that kind, or its first.
    groupRow.replaceChildren(...groups.map((group) => {
        const remembered = group.layers.find(layer => layer.key === surfaceState.lastOfGroup[group.key]);
        return button(group.label, group === current, group === current ? surfaceState.layerKey : (remembered ?? group.layers[0]).key);
    }));
    if (current) surfaceState.lastOfGroup[current.key] = surfaceState.layerKey;
    const variants = current && current.layers.length > 1 ? current.layers : [];
    variantRow.replaceChildren(...variants.map(layer => button(layer.short, layer.key === surfaceState.layerKey, layer.key)));
    variantRow.hidden = variants.length === 0;
    if (current) variantRow.setAttribute('aria-label', `Which ${current.label.toLowerCase()} layer`);
}

// The slider runs from the hour under way to the end of the run: a run's first hours are
// already past when it reaches the page.
function setupHourSlider(payload) {
    const hourSlider = document.getElementById('forecast-hour');
    if (!hourSlider || !payload) return;
    const last = Math.max(0, (Array.isArray(payload.valid_times) ? payload.valid_times.length : 1) - 1);
    hourSlider.min = String(Math.min(surfaceState.fromHour, last));
    hourSlider.max = String(last);
    hourSlider.value = String(surfaceState.hourIndex);
}

function startPlaying() {
    if (surfaceState.playTimer || !surfaceState.payload) return;
    surfaceState.playTimer = setInterval(advanceForecastFrame, surfaceState.playMs);
    drawPlayButton();
}

function stopPlaying() {
    if (!surfaceState.playTimer) return;
    clearInterval(surfaceState.playTimer);
    surfaceState.playTimer = null;
    drawPlayButton();
}

function drawPlayButton() {
    const playButton = document.getElementById('forecast-play');
    if (!playButton) return;
    const playing = Boolean(surfaceState.playTimer);
    playButton.setAttribute('aria-pressed', String(playing));
    const icon = playButton.querySelector('i');
    if (icon) icon.className = playing ? 'fas fa-pause' : 'fas fa-play';
    const label = playButton.querySelector('.play-label');
    if (label) label.textContent = playing ? 'Pause' : 'Play';
}

// One hour on; after the run's last hour, back to the hour under way.
function advanceForecastFrame() {
    const payload = surfaceState.payload;
    if (!payload) return;
    const last = payload.valid_times.length - 1;
    surfaceState.hourIndex = surfaceState.hourIndex < last ? surfaceState.hourIndex + 1 : Math.min(surfaceState.fromHour, last);
    renderSurfaceForecast();
}

// ── Colours ────────────────────────────────────────────────────────────────────────────

const textColour = () => tokenRgb('--color-text');

// ── Drawing ────────────────────────────────────────────────────────────────────────────

function renderSurfaceForecast() {
    const payload = surfaceState.payload;
    const layer = layerByKey(surfaceState.layerKey);
    if (!payload || !weatherMap || !layer) {
        renderNoSurfaceData(`${modelName(selectedModel())} surface layer data unavailable`);
        return;
    }
    if (!surfaceState.fit) {
        renderNoSurfaceData('This run\'s grid could not be placed on the map');
        return;
    }

    // The reader's units: on Metric the map has metric bands of its own (mapLayers.js).
    const units = pageUnits();
    const scale = scaleFor(layer.scale, units);
    const [rows, cols] = payload.grid.shape;
    const values = layerValues(layer, payload, surfaceState.hourIndex, surfaceState.fromHour, units);
    surfaceState.values = values;
    surfaceState.units = units;
    if (!values.some(value => Number.isFinite(value))) {
        renderNoSurfaceData(`${layer.label}: this run has no values for this hour`);
        return;
    }

    const colours = scale.colours.map((colour) => {
        const rgb = bandRgb(colour);
        return rgb ? [...rgb, RASTER_ALPHA] : null;
    });
    const ink = textColour();
    fieldOverlay.setPicture(
        rasterise(values, rows, cols, RASTER_FACTOR, scale, colours, ink ? [...ink, EDGE_ALPHA] : null),
        surfaceState.fit.corners);

    fitMapToPayload(payload);
    if (windLayerGroup) windLayerGroup.clearLayers();
    // Arrows belong to one hour; a layer that covers the whole run has no one hour to show.
    if (surfaceState.showWind && !layer.wholeRun) {
        renderWindVectors(payload, surfaceState.hourIndex);
    }

    updateTimeControls(payload, layer);
    updateCurrentDisplay(payload, layer);
    updateLegend(layer, scale, values);
    updateSpecialConditions(payload, units);
    updateMapSource(payload);
    updateReadout(null);

    const note = document.getElementById('layer-note');
    if (note) note.textContent = `${layerNote(layer, units)} Colour bands are drawn between model points about 6 km apart, so nothing narrower than that shows.`;
    setForecastStatus(`Showing ${layer.label.toLowerCase()}${layer.wholeRun ? `, ${runWindowLabel(payload)}` : ` for ${hourLabel(payload)}`}.`);
}

const hourLabel = (payload) => {
    const validTime = payload.valid_times?.[surfaceState.hourIndex];
    return validTime ? formatValidTime(validTime) : 'the selected hour';
};

/** "11 PM to Fri 8 AM": the hours a whole-run layer covers. */
function runWindowLabel(payload) {
    const times = Array.isArray(payload.valid_times) ? payload.valid_times : [];
    const from = times[Math.min(surfaceState.fromHour, times.length - 1)];
    const to = times.at(-1);
    return from && to ? `${formatValidTime(from)} to ${formatValidTime(to)}` : 'now to the end of the run';
}

// The slider and its label. A layer that covers the whole run does not move with the slider,
// so the slider and the play button are switched off while one is showing.
function updateTimeControls(payload, layer) {
    const hourSlider = document.getElementById('forecast-hour');
    const hourText = document.getElementById('forecast-hour-label');
    const playButton = document.getElementById('forecast-play');
    const wholeRun = Boolean(layer.wholeRun);
    if (wholeRun) stopPlaying();
    if (hourSlider) {
        hourSlider.disabled = wholeRun;
        hourSlider.value = String(surfaceState.hourIndex);
        hourSlider.setAttribute('aria-valuetext', hourLabel(payload));
    }
    if (playButton) playButton.disabled = wholeRun;
    if (hourText) {
        const hoursOn = surfaceState.hourIndex - surfaceState.fromHour;
        const ahead = hoursOn <= 0 ? 'the hour under way' : `${hoursOn} hour${hoursOn === 1 ? '' : 's'} on`;
        hourText.textContent = wholeRun ? runWindowLabel(payload) : `${hourLabel(payload)} (${ahead})`;
    }
}

const ARROW_SPACING_PX = 44;

/** How many grid points to skip between arrows so they do not crowd at the map's zoom. */
function arrowStep(payload) {
    const { lats, lons } = payload.grid;
    if (!weatherMap || !Number.isFinite(lats[0]) || !Number.isFinite(lats[1])) return 3;
    const a = weatherMap.latLngToContainerPoint([lats[0], lons[0]]);
    const b = weatherMap.latLngToContainerPoint([lats[1], lons[1]]);
    const spacing = Math.hypot(a.x - b.x, a.y - b.y);
    return spacing > 0 ? Math.max(1, Math.ceil(ARROW_SPACING_PX / spacing)) : 3;
}

// Arrows are redrawn after a zoom, so that zooming in shows more of them and zooming out fewer.
function redrawWindVectors() {
    const layer = layerByKey(surfaceState.layerKey);
    if (!windLayerGroup || !surfaceState.payload || !layer) return;
    windLayerGroup.clearLayers();
    if (surfaceState.showWind && !layer.wholeRun) renderWindVectors(surfaceState.payload, surfaceState.hourIndex);
}

function renderWindVectors(payload, hourIndex) {
    const { lats, lons } = payload.grid;
    const [rows, cols] = payload.grid.shape;
    const uValues = sliceFieldForHour(payload, 'wind_u_10m_ms', hourIndex);
    const vValues = sliceFieldForHour(payload, 'wind_v_10m_ms', hourIndex);
    // Far enough apart to read as arrows at this zoom: about one every 44 pixels.
    const step = arrowStep(payload);

    for (let row = 0; row < rows; row += step) {
        for (let col = 0; col < cols; col += step) {
            const index = row * cols + col;
            const u = uValues[index];
            const v = vValues[index];
            const lat = lats[index];
            const lon = lons[index];

            if (!Number.isFinite(u) || !Number.isFinite(v) || !Number.isFinite(lat) || !Number.isFinite(lon)) {
                continue;
            }

            const speed = Math.hypot(u, v);
            if (speed < 0.5) continue;

            const arrow = document.createElement('div');
            arrow.className = 'wind-vector-arrow';
            arrow.textContent = '↑';
            arrow.style.transform = `rotate(${(Math.atan2(u, v) * 180) / Math.PI}deg)`;
            const icon = L.divIcon({ className: 'wind-vector-icon', html: arrow, iconSize: [18, 18], iconAnchor: [9, 9] });

            const marker = L.marker([lat, lon], { icon, keyboard: false });
            marker.bindTooltip(`Wind: ${windSpeedLabel(msToMph(speed), { units: surfaceState.units })}`);
            windLayerGroup.addLayer(marker);
        }
    }
}

function fitMapToPayload(payload) {
    if (!weatherMap || weatherMap._surfaceBoundsSet) return;
    // The box asked for, where the file gives it: the grid actually sent runs a little past it
    // on every side, and fitting to that leaves the Basin small in the middle of the map.
    const bbox = payload.bbox?.requested?.sw ? payload.bbox.requested : payload.bbox?.actual;
    if (!bbox?.sw || !bbox?.ne) return;
    weatherMap.invalidateSize();

    weatherMap.fitBounds([
        [bbox.sw[0], bbox.sw[1]],
        [bbox.ne[0], bbox.ne[1]]
    ], { padding: [15, 15] });
    weatherMap._surfaceBoundsSet = true;
}

function updateCurrentDisplay(payload, layer) {
    const title = document.getElementById('current-variable');
    const time = document.getElementById('current-time');
    // A model other than HRRR is named on the map itself, not only in the line under it.
    const model = selectedModel();
    if (title) title.textContent = model === 'hrrr' ? layer.label : `${layer.label} (${modelName(model)})`;
    if (time) time.textContent = layer.wholeRun ? runWindowLabel(payload) : hourLabel(payload);
}

// The value under the pointer (or under a tap), read from the same blended field the colours
// are drawn from. `position` is null when the pointer leaves the map.
function updateReadout(position) {
    const readout = document.getElementById('map-readout');
    if (!readout) return;
    const layer = layerByKey(surfaceState.layerKey);
    const payload = surfaceState.payload;
    if (!position || !layer || !payload || !surfaceState.fit || !surfaceState.values.length) {
        readout.textContent = 'Point at the map, or tap it, to read a value.';
        return;
    }
    const [rows, cols] = payload.grid.shape;
    const { col, row } = surfaceState.fit.toGrid(position.lat, position.lng);
    const value = valueAt(surfaceState.values, rows, cols, col, row);
    readout.textContent = Number.isFinite(value)
        ? `${layer.label}: ${formatValue(scaleFor(layer.scale, surfaceState.units), value)}`
        : 'Outside the area the model run covers.';
}

function updateLegend(layer, scale, values) {
    const legend = document.getElementById('weather-legend');
    if (!legend) return;

    const title = document.createElement('div');
    title.className = 'map-legend-title';
    title.textContent = layer.label;

    const bands = legendBands(scale, values);
    if (bands.length === 0) {
        const none = document.createElement('p');
        none.className = 'map-legend-none';
        none.textContent = `Under ${scale.edges[0]} ${scale.unit} everywhere on the map.`;
        legend.replaceChildren(title, none);
        return;
    }

    const list = document.createElement('ul');
    list.className = 'map-legend-scale';
    list.append(...bands.map((band) => {
        const row = document.createElement('li');
        row.className = 'map-legend-row';
        const swatch = document.createElement('span');
        swatch.className = 'map-legend-swatch';
        swatch.setAttribute('aria-hidden', 'true');
        swatch.style.backgroundColor = cssRgb(bandRgb(band.colour));
        // A rain or snow band reads "1 to 3 in (2.5 to 7.6 cm)": the bracketed part is set quieter.
        const text = document.createElement('span');
        const cut = scale.bracket ? band.label.indexOf(' (') : -1;
        if (cut > 0) {
            const metric = document.createElement('span');
            metric.className = 'map-legend-metric';
            metric.textContent = band.label.slice(cut);
            text.append(band.label.slice(0, cut), metric);
        } else {
            text.textContent = band.label;
        }
        row.append(swatch, text);
        return row;
    }));
    legend.replaceChildren(title, list);
}

// What stands out across the map at the selected hour. Each line is a count or a peak over the
// grid points shown, said as that: no Basin-wide average, which would describe no real place.
function updateSpecialConditions(payload, units) {
    const conditions = document.getElementById('special-conditions');
    if (!conditions) return;

    const notesTitle = document.getElementById('map-notes-title');
    if (notesTitle) notesTitle.textContent = `Across the map at ${hourLabel(payload)}`;

    const freezingFraction = fractionBelowValue(sliceFieldForHour(payload, 'temperature_2m_c', surfaceState.hourIndex), 0);
    const maxWind = maxSpeed(
        sliceFieldForHour(payload, 'wind_u_10m_ms', surfaceState.hourIndex),
        sliceFieldForHour(payload, 'wind_v_10m_ms', surfaceState.hourIndex)
    );
    // Snow is a total since the run began (hrrrFields.js); rain is a true hourly amount.
    const snowTotal = maxFinite(runningTotalForHour(payload, 'snowfall_1h_mm', surfaceState.hourIndex));
    const maxRain = maxFinite(sliceFieldForHour(payload, 'rainfall_1h_mm', surfaceState.hourIndex));

    const items = [];
    if (freezingFraction >= 0.5) {
        items.push(renderConditionBlock('alert', 'Freezing:',
            `${Math.round(freezingFraction * 100)}% of the map's grid points are at or below ${temperatureLabel(32, { units })}.`));
    }
    if (mmToIn(snowTotal) >= 1.0) {
        items.push(renderConditionBlock('alert', 'Snow:', `up to ${snowLabel(mmToIn(snowTotal), { units })} since this run began, somewhere on the map.`));
    }
    if (maxRain >= 0.5) {
        items.push(renderConditionBlock('note', 'Rain:', `up to ${liquidLabel(mmToIn(maxRain), { units })} in the hour, somewhere on the map.`));
    }
    if (maxWind >= 10.0) {
        items.push(renderConditionBlock('note', 'Wind:', `up to ${windSpeedLabel(msToMph(maxWind), { units })} somewhere on the map.`));
    }

    if (!items.length) {
        items.push(renderConditionBlock('note', 'Quiet hour:', 'no strong rain, snow, widespread freezing or wind shows on the map.'));
    }

    conditions.replaceChildren(...items);
}

// Where the map's data came from and how old it is. No "next update": a run can come late or
// not at all (HRRR's 23Z run never does), and a promised time would mislead.
function updateMapSource(payload) {
    const source = document.getElementById('map-source');
    if (!source) return;
    const init = Date.parse(payload.init_time);
    const model = selectedModel();
    const name = modelName(model);
    if (!Number.isFinite(init)) {
        source.textContent = `${name} model forecast.`;
        return;
    }
    const now = Date.now();
    const age = Math.max(0, Math.round((now - init) / 3600000));
    const built = Date.parse(payload.generated_at);
    const received = Number.isFinite(built) ? `, prepared ${mountainTime(built, now)}` : '';
    const stride = Number.isFinite(payload.stride) ? payload.stride : 1;
    const grid = stride > 1
        ? `Shown on a ${stride * 3} km grid (every ${stride === 2 ? '2nd' : `${stride}th`} point of the 3 km model).`
        : 'Shown on the model\'s 3 km grid.';
    const cadence = model === 'rrfs'
        ? 'RRFS sends a run every 3 hours, each about 2½ hours after it starts; the 00, 06, 12 and 18Z runs come again to 84 hours about 4 hours after they start.'
        : 'HRRR sends a run every hour, each about 1¾ hours after it starts.';
    source.textContent = `${name} model run from ${modelRunLabel(init)}, ${age} hour${age === 1 ? '' : 's'} old${received}. `
        + `${grid} ${cadence}`;
}

function renderNoSurfaceData(message) {
    stopPlaying();
    surfaceState.values = [];
    if (fieldOverlay) fieldOverlay.clear();
    if (windLayerGroup) windLayerGroup.clearLayers();

    const legend = document.getElementById('weather-legend');
    if (legend) {
        const title = document.createElement('div');
        title.className = 'map-legend-title';
        title.textContent = `${modelName(selectedModel())} forecast map`;
        const none = document.createElement('p');
        none.className = 'map-legend-none';
        none.textContent = message;
        legend.replaceChildren(title, none);
    }

    const title = document.getElementById('current-variable');
    const time = document.getElementById('current-time');
    if (title) title.textContent = `${modelName(selectedModel())} forecast map`;
    if (time) time.textContent = message;
}

function fractionBelowValue(values, threshold) {
    const validValues = values.filter(value => Number.isFinite(value));
    if (!validValues.length) return 0;
    return validValues.filter(value => value <= threshold).length / validValues.length;
}

function maxSpeed(uValues, vValues) {
    let maxValue = 0;
    for (let index = 0; index < uValues.length; index += 1) {
        const u = uValues[index];
        const v = vValues[index];
        if (Number.isFinite(u) && Number.isFinite(v)) {
            maxValue = Math.max(maxValue, Math.hypot(u, v));
        }
    }
    return maxValue;
}

function maxFinite(values) {
    const validValues = values.filter(value => Number.isFinite(value));
    return validValues.length ? Math.max(...validValues) : 0;
}

// One note under the map: a bold word and a sentence, with a left rule. Built from text nodes.
function renderConditionBlock(type, title, description) {
    const note = document.createElement('p');
    note.className = 'map-note';
    note.dataset.kind = type;
    const strong = document.createElement('strong');
    strong.textContent = title;
    note.append(strong, ` ${description}`);
    return note;
}

function nameToRunLabel(filename) {
    const match = filename.match(/_(\d{8})_(\d{4})Z\.json$/);
    if (!match) return filename;
    return formatInitTime(`${match[1]}-${match[2]}`);
}

// A model run: "Thu 8 PM (03Z)". A forecast hour on the map: "Fri 6 AM", or "6 AM" today.
function formatRun(value) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? modelRunLabel(ms) : String(value);
}

function formatValidTime(value) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? mountainTime(ms, Date.now()) : String(value);
}

function setForecastStatus(message) {
    const status = document.getElementById('forecast-status');
    if (status) status.textContent = message;
}
