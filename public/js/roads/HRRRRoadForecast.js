import {
    FORECAST_CORRIDOR_ROADS,
    buildForecastMapData,
    buildRouteForecastSummary,
    forecastColumns,
    getForecastFreshness,
    normalizeHRRRForecastResponse
} from './HRRRForecastModel.js';
import { CorridorTable } from './CorridorTable.js';
import { toMph } from '../met.js';

const HRRR_ENDPOINT = '/api/road-weather/forecast';
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const mountainTimeFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Denver',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short'
});

const mountainHourFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Denver',
    hour: 'numeric',
    minute: '2-digit'
});

function formatMountainTime(value) {
    if (!value) return 'time unavailable';
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? mountainTimeFormatter.format(date) : 'time unavailable';
}

function formatMountainHour(value) {
    if (!value) return '--';
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? mountainHourFormatter.format(date) : '--';
}

// The page's units switch (roads/UnitsSystem.js) holds the answer; storage may be blocked.
function isMetricMode() {
    return unitsSystem.isMetric;
}

function formatTemperatureFromCelsius(value) {
    if (!Number.isFinite(value)) return '--';
    return unitsSystem.formatTemperatureFromCelsius(value);
}

function formatWindFromMetersPerSecond(value) {
    if (!Number.isFinite(value)) return '--';
    return isMetricMode() ? `${(value * 3.6).toFixed(0)} km/h` : `${toMph(value, 'm/s').toFixed(0)} mph`;
}

function formatVisibilityFromKm(value) {
    if (!Number.isFinite(value)) return '--';
    return isMetricMode() ? `${value.toFixed(1)} km` : `${(value / 1.60934).toFixed(1)} mi`;
}

function formatPrecipitationFromMm(value) {
    if (!Number.isFinite(value)) return '--';
    return isMetricMode() ? `${value.toFixed(1)} mm` : `${(value / 25.4).toFixed(2)} in`;
}

function titleCase(value) {
    return String(value || '').replace(/\b\w/g, character => character.toUpperCase());
}

function precipitationSummary(metrics) {
    const types = metrics.precipitationTypes || [];
    if ((metrics.maxPrecipitation || 0) <= 0 && types.length === 0) return 'Dry';
    const type = types.length > 0 ? titleCase(types.join('/')) : 'Precip';
    return `${type} ${formatPrecipitationFromMm(metrics.maxPrecipitation)}`;
}

function pointPrecipitationSummary(forecast) {
    const amount = Number.isFinite(forecast.precip_1hr) ? forecast.precip_1hr : null;
    const type = String(forecast.precip_type || 'none').toLowerCase();
    if ((amount === null || amount <= 0) && type === 'none') return 'Dry';
    return `${titleCase(type)} · ${formatPrecipitationFromMm(amount)}`;
}

function createElement(tagName, className, text = null) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    if (text !== null) element.textContent = text;
    return element;
}

// The stretches of each corridor's real road, as the map draws them.
function corridorRoadStretches(roadWeatherMap) {
    const stretches = [...(roadWeatherMap.roadStretches?.values() ?? [])].map(stretch => stretch.segment);
    return Object.fromEntries(Object.entries(FORECAST_CORRIDOR_ROADS).map(([routeId, road]) => [
        routeId,
        stretches.filter(segment => segment.route === road).map(segment => roadWeatherMap.lineFor(segment))
    ]));
}

function hazardIconClass(level) {
    if (level === 'danger') return 'fas fa-triangle-exclamation';
    if (level === 'caution') return 'fas fa-exclamation-circle';
    if (level === 'clear') return 'fas fa-check-circle';
    return 'fas fa-circle-question';
}

export class HRRRRoadForecastController {
    constructor({ endpoint = HRRR_ENDPOINT, refreshIntervalMs = REFRESH_INTERVAL_MS } = {}) {
        this.endpoint = endpoint;
        this.refreshIntervalMs = refreshIntervalMs;
        this.forecast = null;
        this.refreshTimer = null;
        this.panel = document.getElementById('hrrr-guidance-panel');
        this.statusElement = document.getElementById('hrrr-guidance-status');
        this.metaElement = document.getElementById('hrrr-guidance-meta');
        this.mapControls = document.getElementById('hrrr-map-controls');
        this.mapStatus = document.getElementById('hrrr-map-status');
        this.mapHourControl = document.getElementById('hrrr-map-hour-control');
        this.mapHours = document.getElementById('hrrr-map-hours');
        this.mapLegend = document.getElementById('hrrr-map-legend');
        this.mapModeButtons = [...document.querySelectorAll('[data-hrrr-map-mode]')];
        this.forecastModeButton = document.querySelector('[data-hrrr-map-mode="forecast"]');
        this.mapMode = 'observed';
        this.selectedForecastIndex = 0;
        this.forecastLayerGroup = null;
        this.corridorTable = new CorridorTable(period => this.createPeriodCard(period));

        this.handleUnitsToggle = () => {
            this.renderRouteForecasts();
            if (this.mapMode === 'forecast') this.renderForecastMapLayer();
        };
        this.handleMapModeClick = event => this.setMapMode(event.currentTarget.dataset.hrrrMapMode);
        this.handleForecastHourClick = event => {
            const button = event.target.closest('[data-hrrr-forecast-index]');
            if (!button || button.disabled) return;
            this.setForecastIndex(Number(button.dataset.hrrrForecastIndex));
        };
        this.handleMapLayersRendered = () => {
            if (this.mapMode === 'forecast') this.applyMapMode();
        };
    }

    async init() {
        if (!this.panel || !this.statusElement || !this.metaElement) return;

        this.mapModeButtons.forEach(button => button.addEventListener('click', this.handleMapModeClick));
        this.mapHours?.addEventListener('click', this.handleForecastHourClick);
        window.addEventListener('roads-map:layers-rendered', this.handleMapLayersRendered);
        await Promise.all([this.corridorTable.init(), this.load()]);
        document.getElementById('units-toggle')?.addEventListener('click', this.handleUnitsToggle);
        // `everyWhileVisible` is the page's own (roads/utils.js): a hidden tab asks for nothing.
        this.refreshTimer = everyWhileVisible(() => {
            this.load({ isRefresh: true });
            this.corridorTable.refresh({ refresh: true });
        }, this.refreshIntervalMs);
        window.addEventListener('pagehide', () => this.destroy(), { once: true });
    }

    async load({ isRefresh = false } = {}) {
        if (!isRefresh || !this.forecast) this.renderLoading();

        try {
            const response = await fetch(this.endpoint, {
                headers: { Accept: 'application/json' },
                cache: 'no-store'
            });

            if (!response.ok) {
                throw new Error(response.status === 404 ? 'No current HRRR road run is available' : `Forecast request failed (${response.status})`);
            }

            const payload = await response.json();
            this.forecast = normalizeHRRRForecastResponse(payload);
            this.renderForecast();

            window.dispatchEvent(new CustomEvent('hrrr-road-forecast:ready', {
                detail: { forecast: this.forecast }
            }));
        } catch (error) {
            console.error('Unable to load HRRR road guidance:', error);
            this.renderUnavailable(error.message, Boolean(this.forecast));
        }
    }

    renderLoading() {
        this.panel.dataset.state = 'loading';
        this.statusElement.className = 'hrrr-guidance-status is-loading';
        this.statusElement.hidden = false;
        this.statusElement.textContent = 'Checking the latest model run…';
        this.metaElement.textContent = 'Checking HRRR initialization…';
    }

    renderForecast() {
        const freshness = getForecastFreshness(this.forecast.init_time);
        const model = String(this.forecast.model || 'HRRR').toUpperCase();

        this.panel.dataset.state = freshness.level;
        this.statusElement.className = `hrrr-guidance-status is-${freshness.level}`;
        this.statusElement.hidden = freshness.level === 'fresh';
        this.statusElement.textContent = freshness.level === 'fresh' ? '' : freshness.label;

        this.metaElement.textContent = `${model} initialized ${formatMountainTime(this.forecast.init_time)}`;

        this.renderRouteForecasts();
        this.renderMapHourButtons();
        // Drawing the map's forecast layer again closes a popup on it. While the reader has one
        // open the layer waits: the map redraws when the popup closes, and this layer with it
        // (`handleMapLayersRendered`).
        if (this.mapMode === 'forecast' && !window.roadWeatherMap?.holdForPopup?.()) this.applyMapMode();
    }

    renderUnavailable(message, retainingPreviousRun = false) {
        this.panel.dataset.state = 'unavailable';
        this.statusElement.className = 'hrrr-guidance-status is-unavailable';
        this.statusElement.hidden = false;
        this.statusElement.textContent = retainingPreviousRun
            ? 'Latest update delayed'
            : 'HRRR guidance unavailable';
        this.metaElement.textContent = retainingPreviousRun
            ? `HRRR initialized ${formatMountainTime(this.forecast.init_time)} · Latest update delayed; showing the previous run`
            : 'HRRR initialization unavailable';

        if (!retainingPreviousRun) {
            this.renderRouteUnavailable(message);
            this.renderMapUnavailable();
            return;
        }
        // The run that is kept loses its hours as the clock passes them.
        this.renderMapHourButtons();
        if (this.mapMode === 'forecast' && !window.roadWeatherMap?.holdForPopup?.()) this.applyMapMode();
    }

    renderMapHourButtons() {
        if (!this.forecast || !this.mapHours) return;

        // The hours still ahead of the clock, the same four the corridor table has columns for.
        const hours = forecastColumns(this.forecast);
        if (hours.length === 0) {
            this.renderMapUnavailable();
            return;
        }
        if (!hours.some(hour => hour.index === this.selectedForecastIndex)) {
            this.selectedForecastIndex = hours[0].index;
        }

        const buttons = hours.map(hour => {
            const button = createElement('button', '', hour.label);
            button.type = 'button';
            button.dataset.hrrrForecastIndex = String(hour.index);
            button.setAttribute('aria-label', `Show the HRRR forecast for ${hour.label}`);
            return button;
        });

        this.mapHours.replaceChildren(...buttons);
        if (this.forecastModeButton) this.forecastModeButton.disabled = false;
        this.updateMapControlState();
    }

    renderMapUnavailable() {
        if (this.forecastModeButton) this.forecastModeButton.disabled = true;
        if (this.mapHours) this.mapHours.textContent = 'Forecast unavailable';
        this.setMapMode('observed');
    }

    setMapMode(mode) {
        if (mode === 'forecast' && (!this.forecast || this.forecastModeButton?.disabled)) return;
        this.mapMode = mode === 'forecast' ? 'forecast' : 'observed';
        this.updateMapControlState();
        this.applyMapMode();
    }

    setForecastIndex(index) {
        if (!Number.isInteger(index) || !this.forecast?.forecast_hours?.[index]) return;
        this.selectedForecastIndex = index;
        this.updateMapControlState();
        if (this.mapMode === 'forecast') this.renderForecastMapLayer();
    }

    updateMapControlState() {
        this.mapModeButtons.forEach(button => {
            const isActive = button.dataset.hrrrMapMode === this.mapMode;
            button.classList.toggle('is-active', isActive);
            button.setAttribute('aria-pressed', String(isActive));
        });

        const forecastActive = this.mapMode === 'forecast';
        if (this.mapHourControl) this.mapHourControl.setAttribute('aria-disabled', String(!forecastActive));
        this.mapHours?.querySelectorAll('button').forEach(button => {
            const isSelected = Number(button.dataset.hrrrForecastIndex) === this.selectedForecastIndex;
            button.disabled = !forecastActive;
            button.classList.toggle('is-active', isSelected);
            button.setAttribute('aria-pressed', String(isSelected));
        });
        if (this.mapLegend) this.mapLegend.hidden = !forecastActive;
    }

    applyMapMode() {
        if (this.mapMode === 'forecast') {
            this.setCurrentMapChromeVisible(false);
            this.hideCurrentRoadLayers();
            this.renderForecastMapLayer();
            return;
        }

        this.clearForecastMapLayer();
        this.showCurrentRoadLayers();
        this.setCurrentMapChromeVisible(true);
        if (this.mapStatus) {
            this.mapStatus.textContent = 'Map showing the current UDOT, station, camera, and model blend.';
        }
    }

    hideCurrentRoadLayers() {
        const roadWeatherMap = window.roadWeatherMap;
        if (!roadWeatherMap?.map || !roadWeatherMap.roadLayers) return;
        roadWeatherMap.roadLayers.forEach(layer => {
            if (roadWeatherMap.map.hasLayer(layer)) roadWeatherMap.map.removeLayer(layer);
        });
        // The box describes a current line, so it closes with them.
        roadWeatherMap.selectRoad?.(null);
    }

    setCurrentMapChromeVisible(visible) {
        [
            document.querySelector('.conditions-overlay'),
            document.querySelector('.road-legend-current') || document.querySelector('.road-legend-collapsible')
        ].filter(Boolean).forEach(element => {
            element.hidden = !visible;
            element.setAttribute('aria-hidden', String(!visible));
        });
    }

    showCurrentRoadLayers() {
        const roadWeatherMap = window.roadWeatherMap;
        if (!roadWeatherMap?.map || !roadWeatherMap.roadLayers) return;
        roadWeatherMap.roadLayers.forEach(layer => {
            if (!roadWeatherMap.map.hasLayer(layer)) layer.addTo(roadWeatherMap.map);
        });
    }

    renderForecastMapLayer() {
        const roadWeatherMap = window.roadWeatherMap;
        if (!this.forecast || !roadWeatherMap?.map || !window.L) return;

        this.clearForecastMapLayer();
        this.hideCurrentRoadLayers();

        const mapData = buildForecastMapData(this.forecast, this.selectedForecastIndex, corridorRoadStretches(roadWeatherMap));
        const layerGroup = window.L.layerGroup();
        // A popup keeps clear of the map's controls only where they cover the map. A fixed 300 px
        // on the left was for controls that a phone now has above the map, and left no room.
        const keepClear = ({ popup }) => {
            const { top, bottom } = roadWeatherMap.popupRoom();
            popup.options.autoPanPaddingTopLeft = [12, top];
            popup.options.autoPanPaddingBottomRight = [12, bottom];
            popup.update();
        };

        mapData.routes.forEach(route => {
            route.segments.forEach(segment => {
                const line = window.L.polyline(segment.line, {
                    color: segment.hazard.color,
                    weight: 7,
                    opacity: 0.9,
                    dashArray: '12, 7',
                    lineCap: 'round'
                });
                line.bindPopup(
                    this.createForecastPopup(route.routeName, segment.worstPointName, segment.forecast, segment.hazard, mapData),
                    { maxWidth: 300 }
                );
                line.on('popupopen', keepClear);
                line.addTo(layerGroup);
            });

            route.points.forEach(point => {
                const marker = window.L.circleMarker([point.lat, point.lon], {
                    radius: 5,
                    color: '#ffffff',
                    weight: 2,
                    fillColor: point.hazard.color,
                    fillOpacity: 1
                });
                marker.bindPopup(
                    this.createForecastPopup(route.routeName, point.name, point.forecast, point.hazard, mapData),
                    { maxWidth: 300 }
                );
                marker.on('popupopen', keepClear);
                marker.addTo(layerGroup);
            });
        });

        layerGroup.addTo(roadWeatherMap.map);
        this.forecastLayerGroup = layerGroup;

        if (this.mapStatus) {
            const onRoad = mapData.routes.some(route => route.segments.length > 0);
            this.mapStatus.textContent = `Map showing HRRR +${mapData.hour}h guidance for ${formatMountainTime(mapData.validTime)}. ${onRoad ? 'The dashed line follows the road between forecast points. ' : ''}Each dot is a forecast point.`;
        }
    }

    createForecastPopup(routeName, pointName, forecast, hazard, mapData) {
        const popup = createElement('div', 'hrrr-map-popup');
        popup.append(
            createElement('span', 'hrrr-map-popup-kicker', `HRRR +${mapData.hour}h guidance`),
            createElement('h4', '', routeName),
            createElement('p', 'hrrr-map-popup-location', pointName),
            createElement('p', `hrrr-map-popup-hazard is-${hazard.level}`, `${hazard.label}: ${hazard.reason}`)
        );

        const metrics = createElement('dl', 'hrrr-map-popup-metrics');
        [
            ['Valid', formatMountainTime(mapData.validTime)],
            ['Temperature', formatTemperatureFromCelsius(forecast.temp_2m)],
            ['Wind gust', formatWindFromMetersPerSecond(forecast.wind_gust)],
            ['Visibility', formatVisibilityFromKm(forecast.visibility)],
            ['Precipitation', pointPrecipitationSummary(forecast)]
        ].forEach(([label, value]) => {
            const row = createElement('div', '');
            row.append(createElement('dt', '', label), createElement('dd', '', value));
            metrics.append(row);
        });

        popup.append(metrics, createElement('p', 'hrrr-map-popup-note', 'Atmospheric model guidance—not an observed pavement condition.'));
        return popup;
    }

    clearForecastMapLayer() {
        const map = window.roadWeatherMap?.map;
        if (map && this.forecastLayerGroup && map.hasLayer(this.forecastLayerGroup)) {
            map.removeLayer(this.forecastLayerGroup);
        }
        this.forecastLayerGroup = null;
    }

    renderRouteForecasts() {
        this.corridorTable.setForecast(this.forecast);
        if (!this.forecast) return;

        document.querySelectorAll('[data-hrrr-route]').forEach(container => {
            const summary = buildRouteForecastSummary(this.forecast, container.dataset.hrrrRoute);
            if (!summary) {
                this.renderSingleRouteUnavailable(container, 'No forecast points are configured for this route.');
                return;
            }
            this.renderSingleRouteForecast(container, summary);
        });
    }

    renderSingleRouteForecast(container, summary) {
        container.dataset.state = 'ready';
        container.setAttribute('aria-label', `${summary.routeName} HRRR model guidance`);

        const header = createElement('div', 'hrrr-route-header');
        const title = createElement('div', 'hrrr-route-title');
        title.append(
            createElement('span', 'hrrr-route-kicker', 'HRRR outlook'),
            createElement('strong', '', summary.routeName)
        );

        const onset = createElement('div', `hrrr-hazard-onset is-${summary.onset?.hazard.level || 'clear'}`);
        const onsetIcon = createElement('i', hazardIconClass(summary.onset?.hazard.level || 'clear'));
        onsetIcon.setAttribute('aria-hidden', 'true');

        if (summary.onset) {
            const pointName = summary.onset.worstPoint?.name || 'the route';
            onset.append(
                onsetIcon,
                document.createTextNode(`First concern: ${summary.onset.hazard.reason} near ${pointName} at ${formatMountainHour(summary.onset.validTime)} (+${summary.onset.hour}h)`)
            );
        } else {
            const finalPeriod = summary.periods.at(-1);
            onset.append(
                onsetIcon,
                document.createTextNode(`No modeled weather hazards through ${formatMountainHour(finalPeriod?.validTime)}`)
            );
        }

        header.append(title, onset);

        const periodGrid = createElement('div', 'hrrr-period-grid');
        periodGrid.setAttribute('role', 'list');
        periodGrid.tabIndex = 0;
        periodGrid.setAttribute('aria-label', `${summary.routeName} forecast periods. Scroll horizontally for later hours on smaller screens.`);
        summary.periods.forEach(period => periodGrid.append(this.createPeriodCard(period)));

        container.replaceChildren(header, periodGrid);
    }

    createPeriodCard(period) {
        const card = createElement('article', `hrrr-period-card is-${period.hazard.level}`);
        card.setAttribute('role', 'listitem');

        const timeRow = createElement('div', 'hrrr-period-time');
        // The clock time the hour is valid for. "+4h" counted from the model's start, not from now.
        timeRow.append(createElement('strong', '', formatMountainHour(period.validTime)));

        const hazard = createElement('div', `hrrr-period-hazard is-${period.hazard.level}`);
        const icon = createElement('i', hazardIconClass(period.hazard.level));
        icon.setAttribute('aria-hidden', 'true');
        hazard.append(icon, document.createTextNode(period.hazard.label));

        const reason = createElement('p', 'hrrr-period-reason', period.hazard.reason);
        if (period.hazard.severity > 0 && period.worstPoint?.name) {
            reason.append(document.createTextNode(` · ${period.worstPoint.name}`));
        }

        const metrics = createElement('dl', 'hrrr-period-metrics');
        const metricValues = [
            ['Low', formatTemperatureFromCelsius(period.metrics?.minTemperature)],
            ['Gust', formatWindFromMetersPerSecond(period.metrics?.maxWindGust)],
            ['Vis', formatVisibilityFromKm(period.metrics?.minVisibility)],
            ['Precip', period.hazard.level === 'unavailable' ? '--' : precipitationSummary(period.metrics || {})]
        ];

        metricValues.forEach(([label, value]) => {
            const metric = createElement('div', 'hrrr-period-metric');
            metric.append(createElement('dt', '', label), createElement('dd', '', value));
            metrics.append(metric);
        });

        card.append(timeRow, hazard, reason, metrics);
        return card;
    }

    renderRouteUnavailable(message) {
        this.corridorTable.setForecast(null);
        document.querySelectorAll('[data-hrrr-route]').forEach(container => {
            this.renderSingleRouteUnavailable(container, message);
        });
    }

    renderSingleRouteUnavailable(container, message) {
        container.dataset.state = 'unavailable';
        const unavailable = createElement('p', 'hrrr-route-unavailable');
        const icon = createElement('i', 'fas fa-circle-info');
        icon.setAttribute('aria-hidden', 'true');
        unavailable.append(icon, document.createTextNode(message));
        container.replaceChildren(unavailable);
    }

    destroy() {
        this.corridorTable.destroy();
        this.clearForecastMapLayer();
        this.showCurrentRoadLayers();
        this.setCurrentMapChromeVisible(true);
        document.getElementById('units-toggle')?.removeEventListener('click', this.handleUnitsToggle);
        this.mapModeButtons.forEach(button => button.removeEventListener('click', this.handleMapModeClick));
        this.mapHours?.removeEventListener('click', this.handleForecastHourClick);
        window.removeEventListener('roads-map:layers-rendered', this.handleMapLayersRendered);
        if (this.refreshTimer !== null) {
            window.clearInterval(this.refreshTimer);
            this.refreshTimer = null;
        }
    }
}

function bootHRRRRoadForecast() {
    if (!document.getElementById('hrrr-guidance-panel')) return;
    const controller = new HRRRRoadForecastController();
    window.hrrrRoadForecastController = controller;
    controller.init();
    // A page the back button brings back is the one `pagehide` tore down: start it again.
    window.addEventListener('pageshow', event => {
        if (event.persisted) controller.init();
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootHRRRRoadForecast, { once: true });
} else {
    bootHRRRRoadForecast();
}
