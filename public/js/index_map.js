import { createStationIcon, createStationPopup, legendMarkup } from './mapUtils.js';
import { fetchLiveObservations } from './api.js';
import { describeStation, homeStationIds, markerLayer } from './mapShared.js';
import { LABEL_HEIGHT_PX, hazardShapes, labelWidth, mapKey, placeLabels, stationLabel, zoneRings } from './homeMapLayers.js';
import { onStatusLights } from './homepage-lights.js';
import { storeUnits, storedUnits, watchUnits } from './units.js';

// The homepage map: ozone markers, with the weather a glance needs laid quietly over them.
// Each station carries its air temperature as a small number, and an arrow where the wind is
// up; while the Weather or Roads light is amber or red, the ground it speaks for is drawn
// under the markers (homeMapLayers.js has the rules; the colours are the server's).

// The Basin floor, used until the stations are drawn and whenever there are none to frame.
const BASIN_VIEW = { center: [40.25, -109.9], zoom: 9 };

// Initialize map with proper center and zoom for dashboard view
const map = L.map('map', {
    zoomControl: false,
    scrollWheelZoom: false,
    doubleClickZoom: false,
    dragging: false,
    touchZoom: false,
    boxZoom: false,
    keyboard: false
}).setView(BASIN_VIEW.center, BASIN_VIEW.zoom);

// Re-fit on resize: the map cannot be dragged or zoomed, so it must always frame the stations.
window.addEventListener('resize', function() {
    setTimeout(() => {
        map.invalidateSize();
        frameStations();
    }, 100);
});

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 15,
    attribution: '© OpenStreetMap contributors'
}).addTo(map);

let kioskMode = false;
let kioskInterval;
let kioskPopupTimeout = null;
let currentStationIndex = 0;
let kioskOrder = []; // Random order for cycling
let markers = [];
let labelMarkers = [];   // the temperature and wind labels, one Leaflet marker each
let windLabels = 0;      // how many of them carry a wind arrow
let shapes = [];         // hazard shapes from the newest status-lights answer
let zoneOutlines;        // nws-zones.json `zones`: undefined until asked for, null if it failed
let drawnShapes = [];    // those of them that are on the map
let hazardDraw = 0;      // counts redraws, so a slow outline fetch cannot draw over a newer answer
const hazardLayer = L.layerGroup().addTo(map);
let useCelsius = storedUnits() === 'metric'; // U.S. until the reader chooses Metric, here or on another page
let lastUnits = {}; // The feed's unit names, kept for rebuilding popups on a unit toggle
const POPUP_OPTIONS = { maxWidth: 300, className: 'station-popup' };
const AUTO_CYCLE_POPUP_DELAY_MS = 220;
const AUTO_CYCLE_PAN_OFFSET_PX = { x: 70, y: 10 };
const AUTO_CYCLE_PAN_DURATION_S = 0.8;
const AUTO_CYCLE_MOVEEND_FALLBACK_MS = Math.round((AUTO_CYCLE_PAN_DURATION_S * 1000) + 160);
let kioskMoveEndHandler = null;

// Wait for DOM to load before setting up
document.addEventListener('DOMContentLoaded', () => {
    renderLegend();
    setupKioskControl();
    updateMiniMap();

    // Auto-refresh every 5 minutes
    setInterval(updateMiniMap, 300000);

    // Every status-lights answer redraws the hazard shapes; a failed one takes them down.
    onStatusLights((body) => {
        shapes = hazardShapes(body);
        drawHazards();
    });
});

function setupKioskControl() {
    // Setup for timer-fill
    const kioskSwitch = document.getElementById('kiosk-switch');
    let timerFill = document.getElementById('timer-fill');
    timerFill = document.createElement('span');
    timerFill.id = 'timer-fill';
    timerFill.className = 'timer-fill';
    kioskSwitch.addEventListener('click', toggleKiosk);
    
    // Setup temperature toggle
    const tempToggle = document.getElementById('temp-toggle');
    if (tempToggle) {
        tempToggle.addEventListener('click', toggleTemperature);
        tempToggle.classList.toggle('active', !useCelsius);
    }
    // The choice may be changed in another tab, or on a page the reader comes back from.
    watchUnits((units) => {
        if ((units === 'metric') === useCelsius) return;
        useCelsius = units === 'metric';
        showUnits();
    });
}

function toggleKiosk() {
    kioskMode = !kioskMode;
    const switchEl = document.getElementById('kiosk-switch');
    const timerFill = document.getElementById('timer-fill');

    if (kioskMode) {
        startKioskMode();
        switchEl.classList.add('active');
        if (timerFill) {
            timerFill.classList.add('running');
        }
    } else {
        stopKioskMode();
        switchEl.classList.remove('active');
        if (timerFill) {
            timerFill.classList.remove('running');
        }
    }
}

function clearKioskPopupTimeout() {
    if (kioskPopupTimeout) {
        clearTimeout(kioskPopupTimeout);
        kioskPopupTimeout = null;
    }
}

function getAutoCyclePanTarget(markerLatLng) {
    const markerPoint = map.latLngToContainerPoint(markerLatLng);
    const targetCenterPoint = L.point(
        markerPoint.x - AUTO_CYCLE_PAN_OFFSET_PX.x,
        markerPoint.y - AUTO_CYCLE_PAN_OFFSET_PX.y
    );
    return map.containerPointToLatLng(targetCenterPoint);
}

function focusMarkerForAutocycle(marker) {
    if (!kioskMode || !marker || !map.hasLayer(marker)) {
        return;
    }

    clearKioskPopupTimeout();
    if (kioskMoveEndHandler) {
        map.off('moveend', kioskMoveEndHandler);
        kioskMoveEndHandler = null;
    }

    const openPopupIfValid = () => {
        if (kioskMoveEndHandler) {
            map.off('moveend', kioskMoveEndHandler);
            kioskMoveEndHandler = null;
        }
        clearKioskPopupTimeout();
        if (!kioskMode || !marker || !map.hasLayer(marker)) return;
        marker.openPopup();
    };

    kioskMoveEndHandler = openPopupIfValid;
    map.on('moveend', kioskMoveEndHandler);
    kioskPopupTimeout = setTimeout(openPopupIfValid, AUTO_CYCLE_MOVEEND_FALLBACK_MS);

    const targetCenter = getAutoCyclePanTarget(marker.getLatLng());
    map.panTo(targetCenter, { animate: true, duration: AUTO_CYCLE_PAN_DURATION_S });
}

function startKioskMode() {
    if (markers.length === 0) return;
    clearInterval(kioskInterval);
    clearKioskPopupTimeout();

    // A shuffled order, kept until the page is left. It opens on the first station that
    // reports ozone, so the first popup shows what the map is for.
    if (kioskOrder.length !== markers.length) {
        const firstIndex = Math.max(0, markers.findIndex(m => !['weather', 'nodata'].includes(m.options.station.status)));
        let otherIndices = [...Array(markers.length).keys()].filter(i => i !== firstIndex);

        const seed = Date.now() % 1000000;
        let rng = seed;
        for (let i = otherIndices.length - 1; i > 0; i--) {
            rng = (rng * 9301 + 49297) % 233280; // Simple LCG
            const j = Math.floor((rng / 233280) * (i + 1));
            [otherIndices[i], otherIndices[j]] = [otherIndices[j], otherIndices[i]];
        }

        kioskOrder = [firstIndex, ...otherIndices];
    }

    currentStationIndex = 0;

    // Start immediately with the first station
    map.closePopup();
    focusMarkerForAutocycle(markers[kioskOrder[currentStationIndex]]);
    currentStationIndex = (currentStationIndex + 1) % kioskOrder.length;

    // Then continue with interval
    kioskInterval = setInterval(() => {
        map.closePopup();
        if (kioskOrder.length === 0) {
            return;
        }
        focusMarkerForAutocycle(markers[kioskOrder[currentStationIndex]]);
        currentStationIndex = (currentStationIndex + 1) % kioskOrder.length;
    }, 4000); // 4 second intervals
}

function stopKioskMode() {
    clearInterval(kioskInterval);
    kioskInterval = null;
    clearKioskPopupTimeout();
    map.closePopup();
}

function toggleTemperature() {
    useCelsius = !useCelsius;
    storeUnits(useCelsius ? 'metric' : 'us');
    showUnits();
}

/** Put the switch, the popups and the labels in the units chosen. */
function showUnits() {
    // The switch is on for U.S. and off for Metric.
    document.getElementById('temp-toggle')?.classList.toggle('active', !useCelsius);

    // Close any open popups
    map.closePopup();

    // Update all marker popups
    markers.forEach(marker => {
        if (marker.options.station) {
            marker.bindPopup(popupFor(marker.options.station), POPUP_OPTIONS);
        }
    });
    drawLabels();
}

function popupFor(station) {
    return createStationPopup(station.name, station.measurements, {
        units: lastUnits,
        observedAt: station.observedAt,
        shownAt: station.shownAt,
        lastReportAt: station.lastReportAt,
        notReportingSince: station.notReportingSince,
        companions: station.companions,
        imperial: !useCelsius
    });
}

// The same legend as Live AQ, from the bands the markers use (mapUtils.js).
function renderLegend() {
    const legend = document.getElementById('aq-legend');
    if (legend) legend.innerHTML = legendMarkup();
}

function frameStations() {
    if (markers.length === 0) {
        map.setView(BASIN_VIEW.center, BASIN_VIEW.zoom);
        drawLabels();
        return;
    }
    const bounds = L.latLngBounds(markers.map(m => m.getLatLng()));
    // No animation: the labels are placed from where the markers land, straight after this.
    map.fitBounds(bounds, { padding: [24, 24], maxZoom: 10, animate: false });
    drawLabels();
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(name, attributes = {}) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
}

/** The wind arrow: drawn pointing north, turned to the way the air is moving. */
function windArrow(towards = 90) {
    const arrow = svg('svg', { class: 'map-wind-arrow', viewBox: '0 0 10 10', 'aria-hidden': 'true' });
    arrow.style.transform = `rotate(${Math.round(towards)}deg)`;
    arrow.append(svg('path', { d: 'M5 0.5 8.6 9.5 5 7.2 1.4 9.5Z' }));
    return arrow;
}

function labelElement(label) {
    const box = document.createElement('span');
    box.className = 'map-label';
    // The popup says the same in words; a screen reader does not need both.
    box.setAttribute('aria-hidden', 'true');
    if (label.temp) {
        const temp = document.createElement('span');
        temp.className = 'map-label-temp';
        temp.textContent = label.temp;
        box.append(temp);
    }
    if (label.wind) {
        const wind = document.createElement('span');
        wind.className = 'map-label-wind';
        wind.title = label.wind.words;
        wind.append(windArrow(label.wind.towards), label.wind.speed);
        box.append(wind);
    }
    return box;
}

/**
 * A small number beside each station (and an arrow where the wind is up), placed so that no
 * label covers a marker or another label. Redrawn whenever the markers, the frame or the
 * units change.
 */
function drawLabels() {
    labelMarkers.forEach(marker => map.removeLayer(marker));
    labelMarkers = [];
    windLabels = 0;

    const size = map.getSize();
    const items = [];
    for (const marker of markers) {
        const station = marker.options.station;
        const label = station ? stationLabel(station.measurements, lastUnits, !useCelsius) : null;
        if (!label) continue;
        const point = map.latLngToContainerPoint(marker.getLatLng());
        items.push({
            id: station.stid, marker, label,
            x: point.x, y: point.y, r: marker.options.icon.options.iconSize[0] / 2,
            w: labelWidth(label), h: LABEL_HEIGHT_PX
        });
    }
    const placed = placeLabels(items, { width: size.x, height: size.y });
    for (const item of items) {
        const at = placed.get(item.id);
        if (!at) continue;
        const labelMarker = L.marker(item.marker.getLatLng(), {
            icon: L.divIcon({
                className: 'map-label-icon',
                html: labelElement(item.label),
                iconSize: [item.w, item.h],
                iconAnchor: [-at.dx, -at.dy]
            }),
            interactive: false,
            keyboard: false,
            zIndexOffset: -50
        }).addTo(map);
        labelMarkers.push(labelMarker);
        if (item.label.wind) windLabels += 1;
    }
    renderKey();
}

/** The alert zones' outlines (scripts/build-nws-zones.py), fetched once, when first needed. */
async function loadZoneOutlines() {
    if (zoneOutlines !== undefined) return;
    try {
        const response = await fetch('/public/reference/nws-zones.json', { signal: AbortSignal.timeout(5000) });
        zoneOutlines = response.ok ? (await response.json()).zones ?? null : null;
    } catch (error) {
        zoneOutlines = null;
    }
}

function nameTooltip(layer, name) {
    if (!name) return;
    // Text from the server goes in as text, never as HTML.
    const text = document.createElement('span');
    text.textContent = name;
    layer.bindTooltip(text, { sticky: true, className: 'hazard-tooltip' });
}

/**
 * The ground the Weather and Roads lights speak for: an alert as a hatched area, a road
 * stretch as a line, each in its light's colour, under the markers. A zone whose outline is
 * not in the file is not drawn; the tile still names the alert.
 */
async function drawHazards() {
    const draw = ++hazardDraw;
    if (shapes.some(shape => shape.kind === 'zone')) await loadZoneOutlines();
    if (draw !== hazardDraw) return;
    hazardLayer.clearLayers();

    const drawn = [];
    for (const shape of shapes.filter(shape => shape.kind !== 'line')) {
        const rings = shape.kind === 'zone' ? zoneRings(zoneOutlines, shape.code) : shape.rings;
        if (!rings) continue;
        const area = L.polygon(rings, {
            className: `hazard-area hazard-${shape.level}`,
            fillColor: `url(#hazard-hatch-${shape.level})`,
            fillOpacity: 1,
            weight: 1.5
        });
        nameTooltip(area, shape.name);
        hazardLayer.addLayer(area);
        drawn.push(shape);
    }
    for (const shape of shapes.filter(shape => shape.kind === 'line')) {
        // A pale casing first, so the line reads against roads of any colour on the basemap.
        hazardLayer.addLayer(L.polyline(shape.path, { className: 'hazard-road-casing', weight: 7, interactive: false }));
        const road = L.polyline(shape.path, { className: `hazard-road hazard-${shape.level}`, weight: 4 });
        nameTooltip(road, shape.name);
        hazardLayer.addLayer(road);
        drawn.push(shape);
    }
    drawnShapes = drawn;
    renderKey();
}


function keySwatch(entry) {
    if (entry.kind === 'figures') {
        const sample = document.createElement('span');
        sample.className = 'map-key-swatch map-label';
        sample.textContent = entry.sample;
        return sample;
    }
    if (entry.kind === 'wind') {
        const sample = document.createElement('span');
        sample.className = 'map-key-swatch map-label';
        sample.append(windArrow());
        return sample;
    }
    const swatch = svg('svg', { class: `map-key-swatch hazard-${entry.level}`, viewBox: '0 0 22 12', 'aria-hidden': 'true' });
    swatch.append(entry.kind === 'line'
        ? svg('line', { class: 'hazard-road', x1: 1, y1: 6, x2: 21, y2: 6, 'stroke-width': 4 })
        : svg('rect', { class: 'hazard-area', x: 1, y: 1, width: 20, height: 10, fill: `url(#hazard-hatch-${entry.level})`, 'stroke-width': 1.5 }));
    return swatch;
}

/** The key under the map for what is drawn now; hidden while there is nothing to explain. */
function renderKey() {
    const key = document.getElementById('map-key');
    if (!key) return;
    const entries = mapKey({ labels: labelMarkers.length, winds: windLabels, shapes: drawnShapes, imperial: !useCelsius });
    key.replaceChildren(...entries.map(entry => {
        const item = document.createElement('span');
        item.className = 'map-key-item';
        const sample = keySwatch(entry);
        if (!(sample instanceof SVGElement)) sample.setAttribute('aria-hidden', 'true');
        item.append(sample, entry.text);
        return item;
    }));
    key.hidden = entries.length === 0;
}

async function updateMiniMap() {
    try {
        const { observations, metadata } = await fetchLiveObservations();
        lastUnits = observations._units || {};
        const now = new Date();

        markers.forEach(marker => map.removeLayer(marker));
        markers = [];

        // The Basin floor stations (config.js), each with its own readings; a monitor known to
        // have stopped reporting is drawn grey with the date.
        for (const stid of homeStationIds(observations, metadata)) {
            const station = describeStation(stid, { observations, metadata, now });
            if (!station) continue;

            const marker = L.marker([station.lat, station.lng], {
                icon: createStationIcon(station.status),
                zIndexOffset: markerLayer(station.status),
                title: station.name,
                station
            }).bindPopup(popupFor(station), POPUP_OPTIONS);

            marker.addTo(map);
            markers.push(marker);
        }
        frameStations();
    } catch (error) {
        console.error('Error loading observation data:', error);
    }
}
