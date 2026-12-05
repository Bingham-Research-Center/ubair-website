/**
 * Road Weather Map Module
 * Main map class with UDOT, NWS, and Open-Meteo integration
 * Handles weather stations, cameras, traffic events, snow plows, mountain passes, rest areas
 * Extracted from roads.js as part of refactoring
 */

// Road Weather Map with UDOT, NWS, and Open-Meteo integration
class RoadWeatherMap {
    constructor(mapElementId, options = {}) {
        this.mapElement = document.getElementById(mapElementId);
        this.options = {
            center: options.center || [40.15, -110.1],
            zoom: options.zoom || 8,
            // refreshInterval: options.refreshInterval || 300000, // No longer needed - server handles refresh
            ...options
        };

        this.map = null;
        this.roadLayers = new Map();
        this.lastGoodRoadData = null;
        this.roadFeedUnavailable = false;
        this.roadDataCached = false;
        this.stationMarkers = new Map();
        this.cameraMarkers = new Map();
        this.cameraClusterGroup = null;
        this.trafficEventMarkers = new Map();
        this.closureOverlays = new Map();
        this.snowPlowMarkers = new Map();
        this.snowPlowRoutes = new Map();
        this.mountainPassMarkers = new Map();
        this.restAreaMarkers = new Map();
        this.refreshTimer = null;
        this.weatherStationsVisible = false;
        this.experimentalRoadMode = false;

        this.cameraCycleActive = false;
        this.cameraCycleInterval = null;
        this.cameraCycleIndex = 0;
    }

    init() {
        this.initMap();
        this.setupMapControlCluster();
        this.setupCameraCycleControl();
        this.addLegend();
        this.loadRoadWeatherData();
        this.loadTrafficEvents();
        this.loadTrafficAlerts();
        this.loadSnowPlows();
        this.loadMountainPasses();
        this.loadRestAreas();
        this.startAutoRefresh();
        return this;
    }

    initMap() {
        // Clear any existing map instance
        if (this.map) {
            this.map.remove();
            this.map = null;
        }

        // Check if map element already has Leaflet instance
        if (this.mapElement._leaflet_id) {
            this.mapElement._leaflet_id = null;
            this.mapElement.innerHTML = '';
        }

        // Ensure the container has dimensions before initialization
        if (this.mapElement.offsetWidth === 0 || this.mapElement.offsetHeight === 0) {
            console.warn('Map container has no dimensions, waiting for layout...');
            setTimeout(() => this.initMap(), 100);
            return;
        }

        this.map = L.map(this.mapElement, {
            zoomControl: true,
            scrollWheelZoom: true,
            dragging: true,
            touchZoom: true,
            doubleClickZoom: true,
            boxZoom: true,
            keyboard: true,
            tap: true,
            tapTolerance: 15
        }).setView(this.options.center, this.options.zoom);

        // Force enable dragging after initialization
        if (this.map.dragging) {
            this.map.dragging.enable();
        }

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 15,
            minZoom: 8,
            attribution: '© OpenStreetMap | Road Data: UDOT, HRRR, NWS, Open-Meteo'
        }).addTo(this.map);

        // Create a custom pane for closures to ensure they're always on top
        this.map.createPane('closurePane');
        this.map.getPane('closurePane').style.zIndex = 10000;
        this.map.getPane('closurePane').style.pointerEvents = 'auto';
    }

    resetView() {
        if (!this.map) return;

        window.mapStateManager?.clearMapState();
        window.mapStateManager?.clearRestoreIntent();
        this.map.setView(this.options.center, this.options.zoom, { animate: true });
        updateConditionCards({ resetSelection: true });
    }

    async loadRoadWeatherData() {
        try {
            const data = await roadWeatherDataCache.getData();
            const available = data.sources?.roads?.status !== 'unavailable' &&
                data.status !== 'unavailable' && Array.isArray(data.segments) && data.segments.length > 0;

            if (available) {
                this.lastGoodRoadData = {
                    segments: data.segments,
                    lastUpdated: data.sources?.roads?.lastUpdated || data.lastUpdated || null
                };
                this.roadFeedUnavailable = false;
                this.roadDataCached = data.cached === true || data.status === 'cached';
                this.clearRoadLayers();
                this.renderRoadSegments(data.segments);
                this.updateRoadFeedStatus();
            } else {
                this.showRoadFeedUnavailable();
            }

            // Each layer has its own lifecycle. A road outage must not clear the other feeds.
            if (Array.isArray(data.stations)) {
                this.stationMarkers.forEach(marker => this.map.removeLayer(marker));
                this.stationMarkers.clear();
                this.renderWeatherStations(data.stations);
            }
            if (Array.isArray(data.cameras)) {
                this.clearCameraLayers();
                this.renderTrafficCameras(data.cameras, data.cameraDetections);
            }
        } catch (error) {
            console.error('Error loading road weather data:', error);
            this.showRoadFeedUnavailable();
        }
        window.dispatchEvent(new CustomEvent('roads-map:layers-rendered'));
    }

    showRoadFeedUnavailable() {
        this.roadFeedUnavailable = true;
        this.roadDataCached = true;
        this.clearRoadLayers();
        if (this.lastGoodRoadData) this.renderRoadSegments(this.lastGoodRoadData.segments);
        this.updateRoadFeedStatus();
    }

    formatRoadDataAge(timestamp) {
        const time = formatRoadReportTime(timestamp);
        return time ? `last updated ${time}` : 'update time unavailable';
    }

    updateRoadFeedStatus() {
        const age = this.formatRoadDataAge(this.lastGoodRoadData?.lastUpdated);
        const text = this.roadFeedUnavailable
            ? `Road conditions feed unavailable. ${this.lastGoodRoadData ? `Road conditions ${age}. Showing cached road conditions.` : 'No road conditions are available.'}`
            : `Road conditions ${age}.${this.roadDataCached ? ' Cached road data.' : ''}`;
        const notice = document.getElementById('road-feed-status');
        if (notice) {
            notice.dataset.state = this.roadFeedUnavailable ? 'unavailable' : 'available';
            notice.textContent = text;
        }
        const legend = document.getElementById('road-legend-source');
        if (legend) legend.textContent = `${text} See each road popup for its source and age.`;
    }

    getRoadSourceLabel(segment) {
        const cached = this.roadDataCached || this.roadFeedUnavailable || segment.cached === true;
        let source = 'Source unavailable';
        if (segment.type === 'hrrr_estimated' || segment.source === 'HRRR') source = 'HRRR model estimate';
        else if (segment.type === 'estimated') source = 'Estimated from regional weather';
        else if (segment.type === 'camera_monitored') source = 'Camera analysis';
        else if (segment.source === 'UDOT') source = 'UDOT road record';
        else if (segment.source) source = String(segment.source);
        const names = { udot: 'UDOT road report', hrrr: 'HRRR model estimate', camera: 'camera analysis', station: 'weather stations' };
        const contributors = (segment.overallCondition?.sources || []).map(item => names[item.name] || item.name).filter(Boolean);
        const evidence = contributors.length ? `Condition: ${contributors.join(', ')}` : 'Condition source unavailable';
        const age = this.formatRoadDataAge(segment.lastUpdated || segment.detectionData?.timestamp);
        return `${evidence}; ${cached ? 'Cached ' : ''}${source}; ${age}`;
    }

    renderRoadSegments(segments) {
        if (!Array.isArray(segments)) return;
        segments.forEach(segment => {
            this.renderRoadSegment({
                ...segment,
                condition: segment.overallCondition?.condition || 'gray',
                status: segment.overallCondition?.status || 'No Data'
            });
        });
    }

    renderRoadSegment(segment) {
        const color = this.getSegmentColor(segment.condition);
        const isEstimated = segment.type === 'estimated' || segment.type === 'hrrr_estimated';
        const isCameraMonitored = segment.type === 'camera_monitored';

        let lineStyle = {
            color: color,
            weight: 6,
            opacity: 0.8,
            smoothFactor: 1,
            dashArray: null
        };

        const dataSource = this.getRoadSourceLabel(segment);
        let badgeClass = 'monitored-badge';

        // Adjust styling based on monitoring type
        if (isCameraMonitored) {
            badgeClass = 'camera-monitored-badge';
            lineStyle.weight = 8;
            lineStyle.opacity = 0.9;
            lineStyle.dashArray = '15, 8'; // Distinctive dash pattern for camera monitoring
        } else if (isEstimated) {
            badgeClass = 'estimated-badge';
            lineStyle.weight = 4;
            lineStyle.opacity = 0.6;
            lineStyle.dashArray = '5, 10';
        }

        // All roads now have proper multi-point coordinates
        const roadLayer = L.polyline(segment.coordinates, lineStyle);
        const safeSegmentName = escapeHtml(segment.name || 'Road Segment');
        const safeConditionToken = sanitizeClassToken(segment.condition, 'gray');
        const safeStatus = escapeHtml(segment.status || 'No Data');
        const safeBadgeClass = sanitizeClassToken(badgeClass, 'monitored-badge');

        // Build popup content with additional info for camera-monitored segments
        let popupContent = `
            <div class="road-popup">
                <h4>${safeSegmentName}</h4>
                <div class="road-status ${safeConditionToken}">
                    Status: ${safeStatus}
                </div>
                <div class="${safeBadgeClass}">
                    ${isCameraMonitored ? 'Camera Monitored' : (isEstimated ? 'Estimated' : (segment.source === 'UDOT' ? 'UDOT' : 'Source unavailable'))}
                </div>`;

        // Add camera-specific information with confidence taxonomy
        if (isCameraMonitored && segment.detectionData) {
            const detection = segment.detectionData;

            // Get confidence level info (if available from API, otherwise fallback)
            let confidenceBadge = '';
            if (detection.confidenceLevel) {
                const level = detection.confidenceLevel;
                const safeLevelBadge = sanitizeClassToken(level.badge, 'unknown');
                const safeLevelColor = sanitizeHexColor(level.color, '#6c757d');
                const safeLevelName = escapeHtml(level.name || 'Confidence');
                const safeLevelDisplay = escapeHtml(level.displayText || 'Unknown');
                confidenceBadge = `<span class="confidence-badge confidence-${safeLevelBadge}"
                                         style="background-color: ${safeLevelColor}; color: white; padding: 2px 8px; border-radius: 4px; font-size: 0.85em;"
                                         title="${safeLevelName}: Based on camera analysis and temperature data">
                                        ${safeLevelDisplay}
                                    </span>`;
            } else {
                // Fallback to simple percentage display
                const confidencePercent = Number.isFinite(Number(detection.confidence)) ? Math.round(Number(detection.confidence) * 100) : 0;
                confidenceBadge = `${confidencePercent}%`;
            }

            const safeSnowLevel = escapeHtml(detection.snowLevel || 'Unknown');
            const safeAnalysisTime = detection.timestamp ? new Date(detection.timestamp).toLocaleTimeString() : 'Unknown';
            popupContent += `
                <div class="camera-detection-info">
                    <p><strong>Snow Level:</strong> ${safeSnowLevel}</p>
                    <p><strong>Confidence:</strong> ${confidenceBadge}</p>
                    <p><strong>Last Analysis:</strong> ${safeAnalysisTime}</p>
                </div>`;
        }

        const safeDataSource = escapeHtml(dataSource);
        popupContent += `
                <p class="data-source">${safeDataSource}</p>
            </div>`;

        roadLayer.bindPopup(popupContent);

        // Add click event to update condition cards
        roadLayer.on('click', async function(e) {
            const locationData = {
                name: segment.name,
                sourceType: 'Road',
                roadCondition: segment.roadCondition,
                snowLevel: segment.detectionData?.snowLevel,
                lastUpdated: segment.lastUpdated
            };
            updateConditionCardsWithLocation(locationData);

            // Try to fetch weather data for the clicked point
            const clickLat = e.latlng.lat;
            const clickLng = e.latlng.lng;

            try {
                const weatherResponse = await fetch(`/api/road-weather/openmeteo/${clickLat}/${clickLng}`);
                if (weatherResponse.ok) {
                    const weatherData = await weatherResponse.json();
                    if (weatherData && weatherData.current) {
                        locationData.windSpeed = weatherData.current.windSpeed;
                        locationData.windSpeedUnit = 'km/h';
                        locationData.precipitation = weatherData.current.precipitation;
                        if (weatherData.current.visibility !== null && weatherData.current.visibility !== undefined) {
                            locationData.visibility = weatherData.current.visibility;
                            locationData.visibilityUnit = 'm';
                        }
                        locationData.temperature = weatherData.current.temperature;
                    }
                }
            } catch (error) {
                console.error('Error fetching road weather:', error);
            }

            updateConditionCardsWithLocation(locationData, { refresh: true });
        });

        roadLayer.on('mouseover', function(e) {
            const hoverWeight = isCameraMonitored ? 10 : 8;
            this.setStyle({ weight: hoverWeight, opacity: 1 });
        });

        roadLayer.on('mouseout', function(e) {
            const normalWeight = isCameraMonitored ? 8 : 6;
            const normalOpacity = isCameraMonitored ? 0.9 : 0.8;
            this.setStyle({ weight: normalWeight, opacity: normalOpacity });
        });

        roadLayer.addTo(this.map);
        this.roadLayers.set(segment.id, roadLayer);
    }

    renderWeatherStations(stations) {
        if (!stations || stations.length === 0) return;

        stations.forEach(station => {
            this.renderWeatherStation(station);
        });
    }

    renderWeatherStation(station) {
        const color = this.getConditionColor(station.condition.condition);
        const marker = L.marker([station.lat, station.lng], {
            icon: L.divIcon({
                html: '<i class="fas fa-thermometer-half" aria-hidden="true"></i>',
                className: 'weather-station-marker',
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            })
        });

        // Format temperature and wind values using units system
        const airTemp = unitsSystem.formatTemperature(station.airTemperature);
        const surfaceTemp = station.surfaceTemp ? unitsSystem.formatTemperature(station.surfaceTemp) : '--';
        const humidityValue = Number.isFinite(Number(station.relativeHumidity)) ? Math.round(Number(station.relativeHumidity)) : null;
        const humidity = humidityValue !== null ? `${humidityValue}%` : '--';
        const windSpeed = station.windSpeedAvg ? unitsSystem.formatWindSpeed(station.windSpeedAvg) : '--';
        const windDir = station.windDirection || '--';
        const windGust = station.windSpeedGust ? unitsSystem.formatWindSpeed(station.windSpeedGust) : '--';
        const safeStationName = escapeHtml(station.name || 'Weather Station');
        const safeConditionClass = sanitizeClassToken(station.condition?.condition, 'unknown');
        const safeConditionStatus = escapeHtml(station.condition?.status || 'Unknown');
        const safeSurfaceStatus = escapeHtml(station.surfaceStatus || 'Unknown');
        const safeWindDir = escapeHtml(windDir);
        const safePrecipitation = escapeHtml(station.precipitation || '');
        const safeUpdatedTime = station.lastUpdated ? new Date(station.lastUpdated).toLocaleTimeString() : 'Unknown';

        marker.bindPopup(`
            <div class="weather-station-popup">
                <h4>${safeStationName}</h4>
                <div class="station-status ${safeConditionClass}">
                    ${safeConditionStatus}
                </div>

                <div class="weather-details">
                    <div class="weather-row">
                        <strong>Air Temperature:</strong> ${airTemp}
                    </div>
                    <div class="weather-row">
                        <strong>Surface Temperature:</strong> ${surfaceTemp}
                    </div>
                    <div class="weather-row">
                        <strong>Surface Status:</strong> ${safeSurfaceStatus}
                    </div>
                    <div class="weather-row">
                        <strong>Humidity:</strong> ${humidity}
                    </div>
                    <div class="weather-row">
                        <strong>Wind:</strong> ${windSpeed} ${safeWindDir}
                    </div>
                    ${station.windSpeedGust ? `<div class="weather-row"><strong>Wind Gusts:</strong> ${windGust}</div>` : ''}
                    ${station.precipitation ? `<div class="weather-row"><strong>Precipitation:</strong> ${safePrecipitation}</div>` : ''}
                </div>

                <div class="data-timestamp">
                    Updated: ${safeUpdatedTime}
                </div>
                <div class="data-source">
                    Real-time UDOT Weather Station
                </div>
            </div>
        `, {
            maxWidth: 300
        });

        // Add click handler for weather station marker
        marker.on('popupopen', () => {
            const locationData = {
                name: station.name,
                sourceType: 'Station',
                lastUpdated: station.lastUpdated,
                roadTemp: station.surfaceTemp,
                airTemp: station.airTemperature,
                temperature: station.airTemperature,
                windSpeed: station.windSpeedAvg,
                windGust: station.windSpeedGust,
                visibility: station.visibility,
                precipitation: station.precipitation,
                surfaceStatus: station.surfaceStatus,
                lat: station.lat,
                lng: station.lng
            };

            updateConditionCardsWithLocation(locationData);
        });

        if (this.weatherStationsVisible) {
            marker.addTo(this.map);
        }
        this.stationMarkers.set(station.id, marker);
    }


    renderTrafficCameras(cameras, cameraDetections = []) {
        if (!cameras || cameras.length === 0) return;

        // Recreate camera cluster layer on each render to avoid stale markers
        if (this.cameraClusterGroup && this.map.hasLayer(this.cameraClusterGroup)) {
            this.map.removeLayer(this.cameraClusterGroup);
        }
        if (typeof L.markerClusterGroup === 'function') {
            this.cameraClusterGroup = L.markerClusterGroup({
                showCoverageOnHover: false,
                chunkedLoading: true
            });
        } else {
            console.warn('Leaflet.markercluster is not available; skipping traffic camera rendering to avoid performance issues.');
            this.cameraClusterGroup = null;
            return;
        }

        // Store camera data for click events
        this.cameraData = cameras;
        this.cameraDetections = cameraDetections;

        cameras.forEach(camera => {
            // Find camera analysis data
            const detection = cameraDetections.find(d => d.cameraId === camera.id.toString());
            const safeCameraName = escapeHtml(camera.name || 'Traffic Camera');
            const safeCameraNavId = sanitizeIdentifier(camera.id, 'camera');

            // Determine ring color based on analysis
            let ringColor = '#808080'; // Default gray for no analysis
            let ringOpacity = 0.3;
            let conditionText = 'No Analysis';

            if (detection) {
                if (detection.temperatureOverride) {
                    ringColor = '#28a745'; // Green for temperature override
                    // A dry pavement report can skip the picture with no temperature to quote.
                    conditionText = detection.temperature == null
                        ? 'Clear' : `Clear (${unitsSystem.formatTemperature(detection.temperature)})`;
                } else {
                    switch (detection.snowLevel) {
                        case 'none':
                            ringColor = '#28a745'; // Green
                            conditionText = 'Clear';
                            break;
                        case 'light':
                            ringColor = '#ffc107'; // Yellow
                            conditionText = 'Light Snow';
                            break;
                        case 'moderate':
                            ringColor = '#fd7e14'; // Orange
                            conditionText = 'Moderate Snow';
                            break;
                        case 'heavy':
                            ringColor = '#dc3545'; // Red
                            conditionText = 'Heavy Snow';
                            break;
                        default:
                            ringColor = '#6c757d'; // Gray
                            conditionText = 'Unknown';
                    }
                }
                ringOpacity = 0.7;
            }

            // Create camera marker with colored ring as part of the icon
            const marker = L.marker([camera.lat, camera.lng], {
                icon: L.divIcon({
                    html: `<div style="
                        width: 30px;
                        height: 30px;
                        border: 3px solid ${ringColor};
                        border-radius: 50%;
                        background: rgba(255,255,255,0.95);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        box-shadow: 0 2px 6px rgba(0,0,0,0.3);
                        font-size: 16px;
                    "><i class="fas fa-video" aria-hidden="true"></i></div>`,
                    className: 'camera-icon-with-condition',
                    iconSize: [36, 36],
                    iconAnchor: [18, 18]
                }),
                zIndexOffset: 1000 // Ensure camera appears above everything
            });

            // Create popup with camera feed and analysis info
            const cameraViews = (Array.isArray(camera.views) ? camera.views : []).map(view => {
                const safeViewDescription = escapeHtml(view.description || 'Camera view');
                const safeViewUrl = sanitizeHttpUrl(view.url || '');
                return `
                    <div class="camera-view">
                        <div class="camera-image-container"
                             onclick="window.mapStateManager.navigateToWebcam('${safeCameraNavId}', window.roadWeatherMap?.map)"
                             style="cursor: pointer;">
                            ${safeViewUrl ? `
                                <img src="${safeViewUrl}" alt="${safeViewDescription}"
                                     onerror="this.style.display='none'; this.nextElementSibling.style.display='block';">
                                <div style="display: none; padding: 10px; background: #f0f0f0; border-radius: 4px; text-align: center;">
                                    Camera feed unavailable
                                </div>
                            ` : `
                                <div style="padding: 10px; background: #f0f0f0; border-radius: 4px; text-align: center;">
                                    Camera feed unavailable
                                </div>
                            `}
                            <div class="click-overlay">
                                <i class="fas fa-expand" aria-hidden="true"></i> Click to view full screen
                            </div>
                        </div>
                        <p>${safeViewDescription}</p>
                    </div>`;
            }).join('') || `
                <div class="camera-view">
                    <div style="padding: 10px; background: #f0f0f0; border-radius: 4px; text-align: center;">
                        Camera feed unavailable
                    </div>
                </div>`;

            // Add analysis info to popup if available
            let analysisInfo = '';
            if (detection) {
                const confidencePercent = Number.isFinite(Number(detection.confidence)) ? Math.round(Number(detection.confidence) * 100) : 0;
                const safeSnowLevel = escapeHtml(detection.snowLevel || 'Unknown');
                const safeConditionText = escapeHtml(conditionText);

                // RWIS station context line
                const rwisLine = detection.rwisData
                    ? (detection.rwisData.tooDistant || Number(detection.rwisData.distance) > 10
                        ? `<p class="rwis-info" style="font-size: 0.85em; color: #999; margin-top: 4px;">
                               No RWIS within 10 mi
                           </p>`
                        : `<p class="rwis-info" style="font-size: 0.85em; color: #555; margin-top: 4px;">
                               <strong>Nearest RWIS:</strong> ${escapeHtml(detection.rwisData.stationName || '')} (${detection.rwisData.distance} mi)<br>
                               <strong>Surface:</strong> ${escapeHtml(detection.rwisData.surfaceStatus || 'N/A')}
                               ${detection.rwisData.surfaceTemp != null ? ` | <strong>Road Temp:</strong> ${Math.round(detection.rwisData.surfaceTemp)}\u00B0F` : ''}
                           </p>`)
                    : '';

                // Experimental per-view breakdown
                const experimentalMode = this.experimentalRoadMode === true;
                const isMixed = detection.displayState === 'mixed' || detection.aggregation?.mixed === true;
                const mixedBadge = (experimentalMode && isMixed)
                    ? `<p><span class="confidence-badge confidence-likely mixed-indicator">~ Mixed Views</span></p>`
                    : '';
                const experimentalDetails = experimentalMode
                    ? this._buildExperimentalDetails(detection)
                    : '';

                analysisInfo = `
                    <div class="analysis-section">
                        ${mixedBadge}
                        <p><strong>Condition:</strong> ${safeConditionText}</p>
                        <p><strong>Confidence:</strong> ${confidencePercent}%</p>
                        ${!detection.temperatureOverride ? `<p><strong>Snow Level:</strong> ${safeSnowLevel}</p>` : ''}
                        ${rwisLine}
                        ${experimentalDetails}
                    </div>`;
            }

            // Popup opens include the camera tour, not just marker clicks.
            marker.on('popupopen', async () => {
                // Combine camera data with detection data
                const locationData = {
                    name: camera.name,
                    sourceType: 'Camera',
                    lastUpdated: detection?.timestamp,
                    // Detection distances are rounded; accept pavement only after the precise lookup.
                    surfaceStatus: null,
                    temperature: detection?.temperature,
                    snowLevel: detection?.snowLevel,
                    confidence: detection?.confidence,
                    temperatureOverride: detection?.temperatureOverride
                };
                updateConditionCardsWithLocation(locationData);

                // Try to fetch weather data for this location
                try {
                    const weatherResponse = await fetch(`/api/road-weather/openmeteo/${camera.lat}/${camera.lng}`);
                    if (weatherResponse.ok) {
                        const weatherData = await weatherResponse.json();
                        if (weatherData && weatherData.current) {
                            locationData.windSpeed = weatherData.current.windSpeed;
                            locationData.windGust = weatherData.current.windGust;
                            locationData.windSpeedUnit = 'km/h';
                            locationData.precipitation = weatherData.current.precipitation;
                            if (weatherData.current.visibility !== null && weatherData.current.visibility !== undefined) {
                                locationData.visibility = weatherData.current.visibility;
                                locationData.visibilityUnit = 'm';
                            }
                            locationData.airTemp = weatherData.current.temperature;
                        }
                    }

                    // Try to get nearest weather station data
                    const stationsResponse = await fetch('/api/road-weather/stations');
                    if (stationsResponse.ok) {
                        const stations = await stationsResponse.json();
                        // Find nearest station
                        let nearestStation = null;
                        let minDistance = Infinity;
                        stations.forEach(station => {
                            const distance = calculateDistance(camera.lat, camera.lng, station.lat, station.lng);
                            if (distance < minDistance) {
                                minDistance = distance;
                                nearestStation = station;
                            }
                        });

                        if (nearestStation && minDistance <= 10) {
                            locationData.roadTemp = nearestStation.surfaceTemp;
                            locationData.surfaceStatus = nearestStation.surfaceStatus;
                            locationData.airTemp ??= nearestStation.airTemperature;
                            if (locationData.windSpeed == null && locationData.windGust == null) {
                                locationData.windSpeed = nearestStation.windSpeedAvg;
                                locationData.windGust = nearestStation.windSpeedGust;
                                locationData.windSpeedUnit = 'mph';
                            }
                        }
                    }
                } catch (error) {
                    console.error('Error fetching weather data:', error);
                }

                // Update the condition cards
                updateConditionCardsWithLocation(locationData, { refresh: true });
            });

            // Minimal popup - just camera feed and analysis
            marker.bindPopup(`
                <div class="camera-popup">
                    <h4>${safeCameraName}</h4>
                    ${cameraViews}
                    ${analysisInfo}
                </div>
            `, {
                maxWidth: this.controlActions ? 320 : 260,
                minWidth: 220,
                className: 'camera-popup-marker',
                closeButton: true,
                autoPan: Boolean(this.controlActions),
                keepInView: false
            });

            // Simple solution: wait for images to load then adjust position
            marker.on('popupopen', () => {
                if (this.controlActions) {
                    const popup = marker.getPopup();
                    // Keep clear of the controls and summary only where they cover the map: on a phone they sit outside it.
                    const map = this.map.getContainer().getBoundingClientRect();
                    const controls = document.getElementById('roads-map-controls').getBoundingClientRect();
                    const strip = document.querySelector('.conditions-overlay');
                    const top = Math.max(0, controls.bottom - map.top) + 12;
                    const bottom = strip && !strip.hidden ? Math.max(30, map.bottom - strip.getBoundingClientRect().top + 14) : 30;
                    popup.options.autoPanPaddingTopLeft = [12, top];
                    popup.options.autoPanPaddingBottomRight = [12, bottom];
                    popup.options.maxHeight = Math.max(100, this.map.getSize().y - top - bottom - 52);
                    popup.update();
                    return;
                }
                setTimeout(() => {
                    // Pan map to ensure popup is visible after images load
                    this.map.panTo(marker.getLatLng(), {
                        animate: true,
                        duration: 0.3
                    });
                }, 500); // Wait half second for images to load
            });


            // Add marker to cluster group instead of directly to map
            if (this.cameraClusterGroup) {
                this.cameraClusterGroup.addLayer(marker);
            } else {
                marker.addTo(this.map);
            }

            this.cameraMarkers.set(camera.id, marker);
        });

        if (this.cameraClusterGroup) {
            this.cameraClusterGroup.addTo(this.map);
        }
    }

    determineStationCondition(station) {
        const surfaceStatus = (station.surfaceStatus || '').toLowerCase();
        const temp = parseFloat(station.roadTemp) || parseFloat(station.airTemp);

        if (surfaceStatus.includes('ice') || surfaceStatus.includes('closed')) {
            return 'danger';
        } else if (surfaceStatus.includes('snow') || (temp && temp <= 32)) {
            return 'caution';
        }
        return surfaceStatus.includes('dry') ? 'good' : 'unknown';
    }

    getSegmentColor(condition) {
        switch(condition) {
            case 'red': return '#dc3545';
            case 'yellow': return '#ffc107';
            case 'green': return '#28a745';
            default: return '#6c757d';
        }
    }

    getConditionColor(condition) {
        switch(condition) {
            case 'danger': return '#dc3545';
            case 'caution': return '#ffc107';
            case 'good': return '#28a745';
            default: return '#6c757d';
        }
    }

    interpretWeatherCode(code) {
        // Open-Meteo weather codes interpretation
        const weatherCodes = {
            0: 'Clear',
            1: 'Mainly Clear', 2: 'Partly Cloudy', 3: 'Overcast',
            45: 'Fog', 48: 'Depositing Rime Fog',
            51: 'Light Drizzle', 53: 'Moderate Drizzle', 55: 'Dense Drizzle',
            56: 'Light Freezing Drizzle', 57: 'Dense Freezing Drizzle',
            61: 'Light Rain', 63: 'Moderate Rain', 65: 'Heavy Rain',
            66: 'Light Freezing Rain', 67: 'Heavy Freezing Rain',
            71: 'Light Snow', 73: 'Moderate Snow', 75: 'Heavy Snow',
            77: 'Snow Grains',
            80: 'Light Rain Showers', 81: 'Moderate Rain Showers', 82: 'Violent Rain Showers',
            85: 'Slight Snow Showers', 86: 'Heavy Snow Showers',
            95: 'Thunderstorm', 96: 'Thunderstorm with Light Hail', 99: 'Thunderstorm with Heavy Hail'
        };
        return weatherCodes[code] || 'Unknown';
    }

    setupMapControlCluster() {
        const cluster = document.getElementById('roads-map-controls');
        this.controlActions = document.getElementById('roads-map-actions');
        if (!cluster || !this.controlActions) return;

        L.DomEvent.disableClickPropagation(cluster);
        L.DomEvent.disableScrollPropagation(cluster);
        L.DomEvent.on(cluster, 'keydown', L.DomEvent.stopPropagation);
        const zoom = this.map.zoomControl?.getContainer();
        if (zoom) this.controlActions.append(zoom);
    }

    setupCameraCycleControl() {
        const control = L.control({ position: 'topleft' });

        control.onAdd = () => {
            const div = L.DomUtil.create('div', 'camera-cycle-control');
            div.innerHTML = `
                <button class="camera-cycle-container camera-cycle-button" id="camera-cycle-toggle"
                        type="button" role="switch" aria-checked="false" aria-label="Toggle camera tour">
                    <span class="camera-cycle-label" aria-hidden="true">Camera tour</span>
                    <span class="camera-cycle-switch" aria-hidden="true">
                        <span class="camera-cycle-slider">
                            <span class="camera-cycle-timer-fill" id="camera-cycle-timer-fill"></span>
                        </span>
                    </span>
                </button>
            `;
            L.DomEvent.disableClickPropagation(div);
            L.DomEvent.disableScrollPropagation(div);
            return div;
        };

        if (this.controlActions) this.controlActions.prepend(control.onAdd(this.map));
        else control.addTo(this.map);

        const toggle = document.getElementById('camera-cycle-toggle');
        const timerFill = document.getElementById('camera-cycle-timer-fill');
        if (!toggle) return;

        toggle.addEventListener('click', () => {
            this.cameraCycleActive = !this.cameraCycleActive;
            toggle.setAttribute('aria-checked', String(this.cameraCycleActive));
            if (this.cameraCycleActive) {
                toggle.classList.add('active');
                if (timerFill) timerFill.style.animation = 'camera-cycle-timer 8s linear infinite';
                this.startCameraCycle();
            } else {
                toggle.classList.remove('active');
                if (timerFill) timerFill.style.animation = 'none';
                this.stopCameraCycle();
            }
        });
    }

    startCameraCycle() {
        const visible = Array.from(this.cameraMarkers.values()).filter(m => this.map.hasLayer(m));
        if (visible.length === 0) return;

        this.cameraCycleIndex = 0;
        visible[0].openPopup();

        this.cameraCycleInterval = setInterval(() => {
            const current = Array.from(this.cameraMarkers.values()).filter(m => this.map.hasLayer(m));
            if (current.length === 0) return;
            this.map.closePopup();
            this.cameraCycleIndex = (this.cameraCycleIndex + 1) % current.length;
            current[this.cameraCycleIndex].openPopup();
        }, 8000);
    }

    stopCameraCycle() {
        if (this.cameraCycleInterval) {
            clearInterval(this.cameraCycleInterval);
            this.cameraCycleInterval = null;
        }
        this.map.closePopup();
    }

    addLegend() {
        const legend = L.control({ position: 'bottomright' });

        legend.onAdd = () => {
            const div = L.DomUtil.create('div', 'road-legend-collapsible');
            div.innerHTML = `
                <button class="legend-toggle" id="legend-toggle" type="button"
                        aria-expanded="false" aria-controls="legend-content">
                    <i class="fas fa-info-circle" aria-hidden="true"></i>
                    <span>Legend</span>
                    <i class="fas fa-chevron-up legend-arrow" id="legend-arrow" aria-hidden="true"></i>
                </button>
                <div class="legend-content" id="legend-content" aria-hidden="true" inert>
                    <div class="legend-items">
                        <div class="legend-section road-legend-current">
                            <h5>Road Conditions</h5>
                            <p id="road-legend-source">See each road popup for its source and age.</p>
                            <div class="legend-item">
                                <span class="color-box" style="background: #28a745;"></span>
                                <span>Clear</span>
                            </div>
                            <div class="legend-item">
                                <span class="color-box" style="background: #ffc107;"></span>
                                <span>Caution</span>
                            </div>
                            <div class="legend-item">
                                <span class="color-box" style="background: #dc3545;"></span>
                                <span>Dangerous</span>
                            </div>
                            <div class="legend-item">
                                <span class="color-box" style="background: #6c757d;"></span>
                                <span>No Data</span>
                            </div>
                        </div>
                        <div class="legend-section">
                            <h5>Map Icons</h5>
                            <div class="legend-item">
                                <span class="icon-box"><i class="fas fa-thermometer-half" aria-hidden="true"></i></span>
                                <span>Weather</span>
                            </div>
                            <div class="legend-item">
                                <span class="icon-box"><i class="fas fa-video" aria-hidden="true"></i></span>
                                <span>Camera</span>
                            </div>
                            <div class="legend-item">
                                <span class="icon-box"><i class="fas fa-hard-hat" aria-hidden="true"></i></span>
                                <span>Construction</span>
                            </div>
                        </div>
                        <div class="legend-section">
                            <h5>Layer Toggles</h5>
                            <label class="legend-toggle-item">
                                <input type="checkbox" id="toggle-weather-stations">
                                <span>Weather Stations</span>
                            </label>
                        </div>
                    </div>
                </div>
            `;

            const forecastLegend = document.getElementById('hrrr-map-legend');
            if (this.controlActions && forecastLegend) {
                div.querySelector('.legend-items').prepend(forecastLegend);
            }

            // Add click event for toggle
            setTimeout(() => {
                const toggle = document.getElementById('legend-toggle');
                const content = document.getElementById('legend-content');
                const arrow = document.getElementById('legend-arrow');

                toggle.addEventListener('click', () => {
                    const isExpanded = content.classList.contains('expanded');
                    const shouldExpand = !isExpanded;

                    content.classList.toggle('expanded', shouldExpand);
                    arrow.classList.toggle('rotated', shouldExpand);
                    toggle.setAttribute('aria-expanded', String(shouldExpand));
                    content.setAttribute('aria-hidden', String(!shouldExpand));
                    content.toggleAttribute('inert', !shouldExpand);
                });

                const stationToggle = document.getElementById('toggle-weather-stations');
                if (stationToggle) {
                    stationToggle.addEventListener('change', (e) => {
                        this.toggleWeatherStations(e.target.checked);
                    });
                }
            }, 100);

            return div;
        };

        if (this.controlActions) {
            this.controlActions.insertBefore(legend.onAdd(this.map), this.controlActions.querySelector('.map-reset-container'));
        } else {
            legend.addTo(this.map);
        }
    }

    toggleWeatherStations(visible) {
        this.weatherStationsVisible = visible;
        this.stationMarkers.forEach(marker => {
            if (visible) {
                marker.addTo(this.map);
            } else {
                this.map.removeLayer(marker);
            }
        });
    }

    clearRoadLayers() {
        this.roadLayers.forEach(layer => this.map.removeLayer(layer));
        this.roadLayers.clear();
    }

    clearCameraLayers() {
        if (this.cameraClusterGroup && this.map.hasLayer(this.cameraClusterGroup)) {
            this.map.removeLayer(this.cameraClusterGroup);
            this.cameraClusterGroup = null;
        } else {
            this.cameraMarkers.forEach(marker => this.map.removeLayer(marker));
        }
        this.cameraMarkers.clear();
    }

    clearLayers() {
        this.clearRoadLayers();
        this.clearCameraLayers();
        this.stationMarkers.forEach(marker => this.map.removeLayer(marker));
        this.stationMarkers.clear();
        this.restAreaMarkers.forEach(marker => this.map.removeLayer(marker));
        this.restAreaMarkers.clear();

        // Note: Traffic event markers and closure overlays are intentionally NOT cleared here
        // They have their own lifecycle managed by loadTrafficEvents() and loadTrafficAlerts()
    }

    startAutoRefresh() {
        // Auto-refresh disabled - server now refreshes UDOT data in background
        // Users always get cached data, preventing API spam and rate limit violations
        // Manual refresh still works via refresh button
    }

    destroy() {
        if (this.refreshTimer) clearInterval(this.refreshTimer);
        this.clearLayers();
        if (this.map) {
            this.map.remove();
            this.map = null;
        }
    }

    _formatSnowLevelLabel(snowLevel) {
        const labels = { none: 'Clear', light: 'Light Snow', moderate: 'Moderate Snow', heavy: 'Heavy Snow', unknown: 'Unknown' };
        return labels[snowLevel] || snowLevel || 'Unknown';
    }

    _buildExperimentalDetails(detection) {
        const spreadPercent = typeof detection.aggregation?.confidenceSpread === 'number'
            ? `${Math.round(detection.aggregation.confidenceSpread * 100)}%` : '--';
        const viewsAnalyzed = detection.aggregation?.viewsAnalyzed ?? '--';
        const viewsAvailable = detection.aggregation?.viewsAvailable ?? '--';
        const perViewHtml = this._getPerViewBreakdownHtml(detection);

        return `
            <p class="experimental-note"><strong>Mode:</strong> Experimental (opt-in)</p>
            <p><strong>View Spread:</strong> ${spreadPercent}</p>
            <p><strong>Views:</strong> ${viewsAnalyzed}/${viewsAvailable} analyzed</p>
            ${perViewHtml}`;
    }

    _getPerViewBreakdownHtml(detection) {
        if (!Array.isArray(detection?.perViewDetections) || detection.perViewDetections.length === 0) {
            return '<p class="experimental-note"><strong>Per-view:</strong> Not available.</p>';
        }

        const rows = detection.perViewDetections.map((view) => {
            const confidence = typeof view.confidence === 'number' ? `${Math.round(view.confidence * 100)}%` : '--';
            const level = this._formatSnowLevelLabel(view.snowLevel);
            const viewName = escapeHtml(view.description || `View ${view.viewIndex + 1}`);
            const suffix = view.error ? ` (${escapeHtml(view.error)})` : '';

            return `<div class="per-view-row">
                <span class="per-view-name">${viewName}</span>
                <span class="per-view-values">${level} · ${confidence}${suffix}</span>
            </div>`;
        }).join('');

        return `<div class="per-view-breakdown"><h5>Per-view breakdown</h5>${rows}</div>`;
    }
}

// Road Weather Map Class Methods Extension
RoadWeatherMap.prototype.loadTrafficEvents = async function() {
        try {
            const response = await fetch('/api/traffic-events/map');
            if (!response.ok) {
                console.error('Failed to load traffic events:', response.status);
                return;
            }

            const data = await response.json();
            if (data.success && data.events) {
                this.addTrafficEventsToMap(data.events);
            }
        } catch (error) {
            console.error('Error loading traffic events:', error);
            // Don't let traffic event errors break the map
        }
    }

RoadWeatherMap.prototype.addTrafficEventsToMap = function(events) {
        // Clear existing traffic event markers
        this.trafficEventMarkers.forEach(marker => {
            this.map.removeLayer(marker);
        });
        this.trafficEventMarkers.clear();

        events.forEach(event => {
            if (!event.latitude || !event.longitude) return;
            const safeDisplayColor = sanitizeHexColor(event.displayColor, '#6c757d');
            const iconClass = getTrafficEventIconClass(event);
            const safeEventName = escapeHtml(event.name || 'Traffic Event');
            const safeRoadwayName = escapeHtml(event.roadwayName || 'Unknown roadway');
            const safeEventType = escapeHtml((event.eventType || 'Unknown').replace(/([A-Z])/g, ' $1').trim());
            const safeDescription = escapeHtml(event.shortDescription || event.description || 'No details available');
            const safeSeverity = escapeHtml(event.severity || '');
            const safePriority = Number.isFinite(Number(event.priority)) ? Number(event.priority) : 0;

            // Create custom icon based on event type
            const iconHtml = `
                <div style="
                    --marker-status-color: ${safeDisplayColor};
                    background-color: ${safeDisplayColor};
                    color: white;
                    border-radius: 50%;
                    width: 30px;
                    height: 30px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 16px;
                    border: 2px solid white;
                    box-shadow: 0 2px 4px rgba(0,0,0,0.3);
                    font-weight: bold;
                ">
                    <i class="${iconClass}" aria-hidden="true"></i>
                </div>
            `;

            const marker = L.marker([event.latitude, event.longitude], {
                icon: L.divIcon({
                    html: iconHtml,
                    className: 'traffic-event-marker',
                    iconSize: [30, 30],
                    iconAnchor: [15, 15]
                }),
                zIndexOffset: 500
            });

            // Create popup content
            const popupContent = `
                <div class="traffic-event-popup" style="max-width: 300px;">
                    <p class="data-source">${escapeHtml(formatUDOTReportAge(event))}</p>
                    <h4 style="margin: 0 0 10px 0; color: ${safeDisplayColor};">
                        ${safeEventName}
                    </h4>
                    <div style="margin-bottom: 8px;">
                        <strong>Road:</strong> ${safeRoadwayName}
                    </div>
                    <div style="margin-bottom: 8px;">
                        <strong>Type:</strong> ${safeEventType}
                    </div>
                    ${event.isFullClosure ? '<div style="color: #dc2626; font-weight: bold; margin-bottom: 8px;">FULL CLOSURE</div>' : ''}
                    <div style="margin-bottom: 8px;">
                        <strong>Description:</strong><br>
                        <div style="background: #f8f9fa; padding: 8px; border-radius: 4px; font-size: 14px; margin-top: 4px;">
                            ${safeDescription}
                        </div>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px; font-size: 12px; color: #666;">
                        <span><strong>Priority:</strong> ${safePriority}/10</span>
                        ${event.severity ? `<span><strong>Severity:</strong> ${safeSeverity}</span>` : ''}
                    </div>
                    <div style="margin-top: 8px; font-size: 11px; color: #999;">
                        <strong>Start:</strong> ${new Date(event.startDate).toLocaleString()}<br>
                        ${event.plannedEndDate ? `<strong>End:</strong> ${new Date(event.plannedEndDate).toLocaleString()}` : ''}
                    </div>
                </div>
            `;

            marker.bindPopup(popupContent);
            marker.addTo(this.map);

            this.trafficEventMarkers.set(event.id, marker);
        });


        // Add road closure overlays
        this.addRoadClosureOverlays(events);
    }

RoadWeatherMap.prototype.addRoadClosureOverlays = function(events) {
        // Clear existing closure overlays
        this.closureOverlays.forEach(overlay => {
            this.map.removeLayer(overlay);
        });
        this.closureOverlays.clear();

        events.forEach(event => {
            // Only show closures for full closures or high-priority disruptions
            const shouldShowClosure = event.isFullClosure ||
                                    event.priority >= 15 ||
                                    event.eventType === 'closures' ||
                                    (event.description && event.description.toLowerCase().includes('closed'));

            if (!shouldShowClosure || !event.encodedPolyline) {
                return;
            }

            try {
                // Decode the polyline to get coordinates
                const coordinates = this.decodePolyline(event.encodedPolyline);

                if (coordinates.length > 1) {
                    // Create a red polyline overlay for the closure
                    const closureOverlay = L.polyline(coordinates, {
                        color: '#dc2626',
                        weight: 12,
                        opacity: 1.0,
                        className: 'road-closure-overlay',
                        pane: 'closurePane'
                    });
                    const safeRoadwayName = escapeHtml(event.roadwayName || 'Unknown road');
                    const safeLocation = escapeHtml(event.location || 'Location unavailable');

                    // Add popup with closure information
                    const popupContent = `
                        <div class="closure-popup">
                            <p class="data-source">${escapeHtml(formatUDOTReportAge(event))}</p>
                            <h4 style="margin: 0 0 8px 0; color: #dc2626;">
                                Road Closure
                            </h4>
                            <p style="margin: 0 0 4px 0;"><strong>${safeRoadwayName}</strong></p>
                            <p style="margin: 0 0 8px 0; font-size: 12px;">${safeLocation}</p>
                            <p style="margin: 0; font-size: 11px; color: #666;">
                                Click marker for full details
                            </p>
                        </div>
                    `;

                    closureOverlay.bindPopup(popupContent);
                    closureOverlay.addTo(this.map);

                    this.closureOverlays.set(event.id, closureOverlay);
                }
            } catch (error) {
                console.error('Error creating closure overlay for event', event.id, error);
            }
        });
    }

RoadWeatherMap.prototype.decodePolyline = function(encoded) {
        // Google Polyline Algorithm 5 decoder
        let index = 0;
        const len = encoded.length;
        let lat = 0;
        let lng = 0;
        const coordinates = [];

        while (index < len) {
            let b;
            let shift = 0;
            let result = 0;

            do {
                b = encoded.charCodeAt(index++) - 63;
                result |= (b & 0x1f) << shift;
                shift += 5;
            } while (b >= 0x20);

            const dlat = ((result & 1) ? ~(result >> 1) : (result >> 1));
            lat += dlat;

            shift = 0;
            result = 0;

            do {
                b = encoded.charCodeAt(index++) - 63;
                result |= (b & 0x1f) << shift;
                shift += 5;
            } while (b >= 0x20);

            const dlng = ((result & 1) ? ~(result >> 1) : (result >> 1));
            lng += dlng;

            coordinates.push([lat / 1e5, lng / 1e5]);
        }

        return coordinates;
    }

RoadWeatherMap.prototype.loadTrafficAlerts = async function() {
        try {
            const response = await fetch('/api/alerts');
            if (!response.ok) throw new Error('Failed to fetch alerts');

            const data = await response.json();
            if (data.success && data.alerts) {
                this.addAlertBasedClosures(data.alerts);
            }
        } catch (error) {
            console.error('Error loading traffic alerts for map:', error);
        }
    }

RoadWeatherMap.prototype.addAlertBasedClosures = function(alerts) {
        alerts.forEach(alert => {
            // Check if alert indicates a road closure
            const rawMessage = typeof alert.message === 'string' ? alert.message : '';
            const message = rawMessage.toLowerCase();
            const isClosure = message.includes('closed') || message.includes('closure');

            if (!isClosure) return;

            // Extract highway information
            const highwayMatch = rawMessage.match(/(US-\d+|I-\d+|SR-\d+)/gi);
            const milepointMatch = rawMessage.match(/MP\s*(\d+)(?:-(\d+))?/i);

            if (highwayMatch && milepointMatch) {
                const highway = highwayMatch[0];
                const mpStart = parseInt(milepointMatch[1]);
                const mpEnd = milepointMatch[2] ? parseInt(milepointMatch[2]) : mpStart;

                // Create approximate coordinates based on highway and milepoints
                const closureCoords = this.approximateHighwayCoordinates(highway, mpStart, mpEnd);

                if (closureCoords.length > 0) {
                    const safeHighway = escapeHtml(highway);
                    const safeMessage = escapeHtml(rawMessage);
                    const safeSeverity = escapeHtml(alert.severity || 'Unknown');
                    const alertOverlay = L.polyline(closureCoords, {
                        color: '#dc2626',
                        weight: 15,
                        opacity: 1.0,
                        dashArray: '15, 10',
                        className: 'alert-closure-overlay',
                        pane: 'closurePane'
                    });

                    const popupContent = `
                        <div class="alert-closure-popup">
                            <p class="data-source">${escapeHtml(formatUDOTReportAge(alert))}. Approximate closure location.</p>
                            <h4 style="margin: 0 0 8px 0; color: #dc2626;">
                                UDOT Alert: Road Closure
                            </h4>
                            <p style="margin: 0 0 8px 0; font-weight: bold;">${safeHighway}</p>
                            <p style="margin: 0 0 8px 0; font-size: 12px;">${safeMessage}</p>
                            <p style="margin: 0; font-size: 10px; color: #666;">
                                Severity: ${safeSeverity} | Until: ${alert.endTime ? new Date(alert.endTime).toLocaleString() : 'Unknown'}
                            </p>
                        </div>
                    `;

                    alertOverlay.bindPopup(popupContent);
                    alertOverlay.addTo(this.map);

                    this.closureOverlays.set(`alert-${alert.id}`, alertOverlay);
                }
            }
        });
    }

RoadWeatherMap.prototype.loadSnowPlows = async function() {
    try {
        const response = await fetch('/api/road-weather/snow-plows');
        if (!response.ok) {
            console.error('Failed to load snow plows:', response.status);
            return;
        }

        const data = await response.json();
        if (data.success && data.plows) {
            this.renderSnowPlows(data.plows);
        }
    } catch (error) {
        console.error('Error loading snow plows:', error);
    }
}

RoadWeatherMap.prototype.renderSnowPlows = function(plows) {
    // Clear existing snow plow markers and routes
    this.snowPlowMarkers.forEach(marker => this.map.removeLayer(marker));
    this.snowPlowMarkers.clear();
    this.snowPlowRoutes.forEach(route => this.map.removeLayer(route));
    this.snowPlowRoutes.clear();

    plows.forEach(plow => {
        // Create custom icon based on plow status
        let iconColor = '#10b981'; // Green for active
        let iconSize = 32;
        let pulseAnimation = '';
        const bearingAngle = Number.isFinite(Number(plow.bearingAngle)) ? Number(plow.bearingAngle) : 0;
        const safeFleetId = escapeHtml(plow.fleetId || 'Unknown');
        const safeStatusText = escapeHtml((plow.status || 'unknown').toUpperCase());
        const safeBearing = escapeHtml(plow.bearing || 'Unknown');
        const safeVehicleId = escapeHtml(plow.name || 'Unknown');
        const safeLastUpdate = Number.isFinite(Number(plow.lastUpdateMinutesAgo))
            ? `${Math.max(0, Math.round(Number(plow.lastUpdateMinutesAgo)))} minutes ago`
            : 'Unknown';

        if (plow.status === 'active') {
            iconColor = '#10b981'; // Green
            pulseAnimation = 'animation: pulse 2s infinite;';
        } else if (plow.status === 'recent') {
            iconColor = '#f59e0b'; // Yellow
        } else if (plow.status === 'idle') {
            iconColor = '#6b7280'; // Gray
            iconSize = 28;
        } else {
            iconColor = '#9ca3af'; // Light gray for inactive
            iconSize = 24;
        }

        // Create rotating plow icon based on bearing
        const iconHtml = `
            <div style="
                position: relative;
                width: ${iconSize}px;
                height: ${iconSize}px;
                ${pulseAnimation}
            ">
                <div style="
                    --marker-status-color: ${iconColor};
                    width: ${iconSize}px;
                    height: ${iconSize}px;
                    background: ${iconColor};
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    transform: rotate(${bearingAngle}deg);
                    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                    border: 2px solid white;
                ">
                    <div style="
                        transform: rotate(-${bearingAngle}deg);
                        font-size: ${iconSize * 0.5}px;
                    "><i class="fas fa-snowplow" aria-hidden="true"></i></div>
                </div>
                ${plow.isActive ? `<div style="
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    width: ${iconSize * 1.5}px;
                    height: ${iconSize * 1.5}px;
                    border: 2px solid ${iconColor};
                    border-radius: 50%;
                    opacity: 0;
                    animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
                "></div>` : ''}
            </div>
            <style>
                @keyframes pulse {
                    0%, 100% { opacity: 1; }
                    50% { opacity: 0.8; }
                }
                @keyframes ping {
                    0% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
                    100% { transform: translate(-50%, -50%) scale(2); opacity: 0; }
                }
            </style>
        `;

        const marker = L.marker([plow.latitude, plow.longitude], {
            icon: L.divIcon({
                html: iconHtml,
                className: 'snow-plow-marker',
                iconSize: [iconSize, iconSize],
                iconAnchor: [iconSize/2, iconSize/2]
            }),
            zIndexOffset: 2000 // Ensure plows appear above other markers
        });

        // Create popup with plow details
        const popupContent = `
            <div class="snow-plow-popup" style="min-width: 250px;">
                <h4 style="margin: 0 0 10px 0; color: ${iconColor};">
                    Snow Plow ${safeFleetId}
                </h4>
                <div style="margin-bottom: 8px;">
                    <strong>Status:</strong>
                    <span class="map-condition-status" style="
                        padding: 2px 8px;
                        border-radius: 12px;
                        background: ${iconColor}20;
                        color: ${iconColor};
                        font-weight: bold;
                    ">${safeStatusText}</span>
                </div>
                <div style="margin-bottom: 8px;">
                    <strong>Direction:</strong> ${safeBearing}
                </div>
                <div style="margin-bottom: 8px;">
                    <strong>Last Update:</strong> ${safeLastUpdate}
                </div>
                <div style="font-size: 11px; color: #666; margin-top: 10px;">
                    Vehicle ID: ${safeVehicleId}
                </div>
            </div>
        `;

        marker.bindPopup(popupContent);
        marker.addTo(this.map);
        this.snowPlowMarkers.set(plow.id, marker);

        // UDOT sends a few recent positions, kilometres apart, with no times and in no fixed order.
        // Joined up they cut across fields and double back, so each is a dot and no path is drawn.
        if (plow.route && plow.route.length > 1) {
            const trail = L.layerGroup(plow.route.map(point => L.circleMarker(point, {
                radius: 3,
                color: iconColor,
                weight: 1,
                fillOpacity: 0.6,
                className: 'snow-plow-route'
            }).bindPopup(`
                <div style="font-size: 12px;">
                    <strong>Snow Plow ${safeFleetId}</strong><br>
                    A recent position; UDOT gives no time for it
                </div>
            `)));

            trail.addTo(this.map);
            this.snowPlowRoutes.set(plow.id, trail);
        }
    });
}

RoadWeatherMap.prototype.loadMountainPasses = async function() {
    try {
        const response = await fetch('/api/road-weather/mountain-passes');
        if (!response.ok) {
            console.error('Failed to load mountain passes:', response.status);
            return;
        }

        const data = await response.json();
        if (data.success && data.passes) {
            this.renderMountainPasses(data.passes);
        }
    } catch (error) {
        console.error('Error loading mountain passes:', error);
    }
}

RoadWeatherMap.prototype.renderMountainPasses = function(passes) {
    // Clear existing mountain pass markers
    this.mountainPassMarkers.forEach(marker => this.map.removeLayer(marker));
    this.mountainPassMarkers.clear();

    passes.forEach(pass => {
        const safePassName = escapeHtml(pass.name || 'Mountain Pass');
        const safeRoadway = escapeHtml(pass.roadway || 'Unknown');
        const safeStationName = escapeHtml(pass.stationName || '');
        const safeElevation = escapeHtml(pass.elevation || 'Unknown');
        const safeSurfaceStatus = escapeHtml(pass.surfaceStatus || 'Unknown');
        const safeWindDirection = escapeHtml(pass.windDirection || '');
        // Determine icon and color based on pass status
        let iconColor, statusText;
        const passRed = '#dc2626';

        switch(pass.status) {
            case 'closed':
                iconColor = passRed;
                statusText = 'CLOSED';
                break;
            case 'hazardous':
                iconColor = passRed;
                statusText = 'HAZARDOUS';
                break;
            case 'caution':
                iconColor = '#f59e0b'; // Yellow
                statusText = 'CAUTION';
                break;
            case 'windy':
                iconColor = '#3b82f6'; // Blue
                statusText = 'WINDY';
                break;
            case 'open':
                iconColor = '#10b981'; // Green
                statusText = 'OPEN';
                break;
            default:
                iconColor = '#6c757d';
                statusText = 'NOT REPORTED';
        }
        const safeStatusText = escapeHtml(statusText);

        // Create mountain pass icon with elevation badge
        const iconHtml = `
            <div style="position: relative;">
                <div style="
                    --marker-status-color: ${iconColor};
                    width: 36px;
                    height: 36px;
                    background: ${iconColor};
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                    border: 2px solid white;
                    font-size: 20px;
                "><i class="fas fa-mountain" aria-hidden="true"></i></div>
                <div style="
                    position: absolute;
                    bottom: -5px;
                    left: 50%;
                    transform: translateX(-50%);
                    background: white;
                    border: 1px solid ${iconColor};
                    border-radius: 10px;
                    padding: 1px 4px;
                    font-size: 9px;
                    font-weight: bold;
                    white-space: nowrap;
                    box-shadow: 0 1px 3px rgba(0,0,0,0.2);
                ">${safeElevation}</div>
            </div>
        `;

        const marker = L.marker([pass.latitude, pass.longitude], {
            icon: L.divIcon({
                html: iconHtml,
                className: 'mountain-pass-marker',
                iconSize: [36, 46],
                iconAnchor: [18, 23]
            }),
            zIndexOffset: 1500 // Above roads but below plows
        });

        // Build detailed popup content
        let weatherInfo = '';
        if (pass.airTemperature != null || pass.windSpeed || pass.surfaceStatus !== 'Unknown') {
            weatherInfo = `
                <div style="margin: 10px 0; padding: 10px; background: #f8f9fa; border-radius: 4px;">
                    <h5 style="margin: 0 0 8px 0; font-size: 12px; color: #666;">Current Conditions</h5>
                    ${pass.airTemperature != null ? `<div><strong>Air Temp:</strong> ${unitsSystem.formatTemperature(pass.airTemperature)}</div>` : ''}
                    ${pass.surfaceTemp ? `<div><strong>Surface:</strong> ${unitsSystem.formatTemperature(pass.surfaceTemp)}</div>` : ''}
                    ${safeSurfaceStatus !== 'Unknown' ? `<div><strong>Surface:</strong> ${safeSurfaceStatus}</div>` : ''}
                    ${pass.windSpeed ? `<div><strong>Wind:</strong> ${unitsSystem.formatWindSpeed(pass.windSpeed)} ${safeWindDirection}</div>` : ''}
                    ${pass.windGust ? `<div><strong>Gusts:</strong> ${unitsSystem.formatWindSpeed(pass.windGust)}</div>` : ''}
                    ${pass.visibility != null ? `<div><strong>Visibility:</strong> ${unitsSystem.formatVisibility(pass.visibility)}</div>` : ''}
                </div>
            `;
        }

        let seasonalInfo = '';
        if (pass.seasonalInfo && pass.seasonalInfo.length > 0) {
            const info = pass.seasonalInfo[0];
            const safeSeasonalStatus = escapeHtml(info.status || '');
            const safeSeasonalDescription = escapeHtml(info.description || '');
            seasonalInfo = `
                <div style="margin: 10px 0; padding: 10px; background: ${info.isClosed ? '#fee2e2' : '#dcfce7'}; border-radius: 4px;">
                    <h5 style="margin: 0 0 8px 0; font-size: 12px; color: #666;">Seasonal Closure</h5>
                    <div style="font-weight: bold; color: ${info.isClosed ? '#dc2626' : '#10b981'};">
                        ${safeSeasonalStatus}
                    </div>
                    <div style="font-size: 11px; margin-top: 4px; color: #666;">
                        ${safeSeasonalDescription}
                    </div>
                </div>
            `;
        }

        const popupContent = `
            <div class="mountain-pass-popup" style="min-width: 280px; max-width: 350px;">
                <h4 style="margin: 0 0 10px 0; display: flex; align-items: center; gap: 8px;">
                    ${safePassName}
                </h4>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                    <span class="map-condition-status" style="
                        padding: 4px 12px;
                        border-radius: 12px;
                        background: ${iconColor}20;
                        color: ${iconColor};
                        font-weight: bold;
                        font-size: 12px;
                    ">${safeStatusText}</span>
                    <span style="font-size: 12px; color: #666;">
                        Elev: ${safeElevation}
                    </span>
                </div>
                <div style="margin-bottom: 8px;">
                    <strong>Highway:</strong> ${safeRoadway}
                </div>
                ${weatherInfo}
                ${seasonalInfo}
                ${pass.stationName ? `
                    <div style="font-size: 11px; color: #999; margin-top: 10px;">
                        Data from: ${safeStationName}
                    </div>
                ` : ''}
            </div>
        `;

        marker.bindPopup(popupContent, {
            maxWidth: 350
        });

        marker.addTo(this.map);
        this.mountainPassMarkers.set(pass.id, marker);
    });
}

RoadWeatherMap.prototype.loadRestAreas = async function() {
    try {
        const response = await fetch('/api/road-weather/rest-areas');
        if (!response.ok) {
            console.error('Failed to load rest areas:', response.status);
            return;
        }

        const data = await response.json();
        if (data.success && data.restAreas) {
            this.renderRestAreas(data.restAreas);
        }
    } catch (error) {
        console.error('Error loading rest areas:', error);
    }
}

RoadWeatherMap.prototype.renderRestAreas = function(restAreas) {
    // Clear existing rest area markers
    this.restAreaMarkers.forEach(marker => this.map.removeLayer(marker));
    this.restAreaMarkers.clear();

    restAreas.forEach(restArea => {
        const safeRestAreaName = escapeHtml(restArea.name || 'Rest Area');
        const safeLocation = escapeHtml(restArea.location || 'Unknown');
        const safeImageUrl = sanitizeHttpUrl(restArea.imageUrl || '');
        const safeNearestCommunities = escapeHtml(restArea.nearestCommunities || '');
        const safeTotalStalls = Number.isFinite(restArea.totalStalls) ? Math.max(0, Math.round(restArea.totalStalls)) : null;
        const safeCarStalls = Number.isFinite(restArea.carStalls) ? Math.max(0, Math.round(restArea.carStalls)) : null;
        const safeTruckStalls = Number.isFinite(restArea.truckStalls) ? Math.max(0, Math.round(restArea.truckStalls)) : null;
        const safeYearBuilt = Number.isFinite(Number(restArea.yearBuilt)) ? Math.round(Number(restArea.yearBuilt)) : null;
        // Create rest area icon with stall count indicator
        const iconHtml = `
            <div style="position: relative;">
                <div style="
                    width: 32px;
                    height: 32px;
                    background: #059669;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                    border: 2px solid white;
                    font-size: 18px;
                "><i class="fas fa-parking" aria-hidden="true"></i></div>
                ${safeTotalStalls > 0 ? `
                    <div style="
                        position: absolute;
                        bottom: -3px;
                        right: -3px;
                        background: #dc2626;
                        color: white;
                        border-radius: 10px;
                        padding: 1px 4px;
                        font-size: 9px;
                        font-weight: bold;
                        min-width: 16px;
                        text-align: center;
                        box-shadow: 0 1px 3px rgba(0,0,0,0.3);
                    ">${safeTotalStalls}</div>
                ` : ''}
            </div>
        `;

        const marker = L.marker([restArea.lat, restArea.lng], {
            icon: L.divIcon({
                html: iconHtml,
                className: 'rest-area-marker',
                iconSize: [36, 36],
                iconAnchor: [18, 18]
            }),
            zIndexOffset: 1200 // Above roads but below most other markers
        });

        // Build detailed popup content
        let facilitiesInfo = '';
        if (safeCarStalls > 0 || safeTruckStalls > 0) {
            facilitiesInfo = `
                <div style="margin: 10px 0; padding: 10px; background: #f8f9fa; border-radius: 4px;">
                    <h5 style="margin: 0 0 8px 0; font-size: 12px; color: #666;">Parking Facilities</h5>
                    ${safeCarStalls > 0 ? `<div><strong>Car Stalls:</strong> ${safeCarStalls}</div>` : ''}
                    ${safeTruckStalls > 0 ? `<div><strong>Truck Stalls:</strong> ${safeTruckStalls}</div>` : ''}
                    <div><strong>Total:</strong> ${safeTotalStalls === null ? 'Not reported' : `${safeTotalStalls} stalls`}</div>
                </div>
            `;
        }

        let imageSection = '';
        if (safeImageUrl) {
            imageSection = `
                <div class="rest-area-image" style="margin: 10px 0;">
                    <img src="${safeImageUrl}"
                         alt="${safeRestAreaName}"
                         style="max-width: 280px; width: 100%; height: auto; border-radius: 4px; cursor: pointer;"
                         onclick="window.open(this.src, '_blank', 'noopener,noreferrer')"
                         onerror="this.style.display='none'; this.nextElementSibling.style.display='block';">
                    <div style="display: none; padding: 10px; background: #f3f4f6; border-radius: 4px; text-align: center; font-size: 12px; color: #6b7280;">
                        Rest area image unavailable
                    </div>
                </div>
            `;
        }

        const popupContent = `
            <div class="rest-area-popup" style="min-width: 250px; max-width: 300px;">
                <h4 style="margin: 0 0 10px 0; display: flex; align-items: center; gap: 8px;">
                    ${safeRestAreaName}
                </h4>
                <div style="margin-bottom: 8px;">
                    <strong>Location:</strong> ${safeLocation}
                </div>
                ${safeYearBuilt ? `
                    <div style="margin-bottom: 8px;">
                        <strong>Year Built:</strong> ${safeYearBuilt}
                    </div>
                ` : ''}
                ${facilitiesInfo}
                ${restArea.nearestCommunities ? `
                    <div style="margin: 10px 0; font-size: 11px; color: #666;">
                        <strong>Nearest Communities:</strong><br>
                        ${safeNearestCommunities}
                    </div>
                ` : ''}
                ${imageSection}
                <div style="font-size: 11px; color: #999; margin-top: 10px;">
                    UDOT Rest Area
                </div>
            </div>
        `;

        marker.bindPopup(popupContent, {
            maxWidth: 320
        });

        marker.addTo(this.map);
        this.restAreaMarkers.set(restArea.id, marker);
    });
}

RoadWeatherMap.prototype.approximateHighwayCoordinates = function(highway, mpStart, mpEnd) {
        // Approximate coordinates for major Uintah Basin highways
        // These are rough approximations based on known highway routes
        const highwayRoutes = {
            'US-40': {
                // US-40 runs east-west through Uintah Basin
                startLat: 40.2999, startLng: -109.9890, // Roosevelt area
                endLat: 40.4555, endLng: -109.5287,     // Vernal area
                direction: 'ew'
            },
            'US-191': {
                // US-191 calibrated using actual UDOT traffic event coordinates
                // MP 272: Lat 39.926392, Lng -110.680996
                // MP 285: Lat 40.060614, Lng -110.520283
                // MP 364-368: Lat 40.609466, Lng -109.470841
                // Helper/US-6 intersection is around MP 252-253 area
                startLat: 39.9, startLng: -110.75,       // Closer to Helper/US-6 intersection
                endLat: 40.6095, endLng: -109.4708,      // North of Vernal (MP ~370)
                direction: 'ns',
                mpRange: { start: 250, end: 370 },       // Milepost range
                knownPoints: [
                    { mp: 252, lat: 39.9, lng: -110.75 },    // Estimated Helper/US-6 area
                    { mp: 272, lat: 39.926392, lng: -110.680996 },
                    { mp: 285, lat: 40.060614, lng: -110.520283 },
                    { mp: 365, lat: 40.609466, lng: -109.470841 }
                ]
            }
        };

        const route = highwayRoutes[highway];
        if (!route) return [];

        // Create coordinates based on milepost positioning if available
        const coords = [];

        if (route.mpRange) {
            let startLat, startLng, endLat, endLng;

            if (route.knownPoints && route.knownPoints.length >= 2) {
                // Use interpolation between known points for better accuracy
                startLat = this.interpolateLatLng(mpStart, route.knownPoints, 'lat');
                startLng = this.interpolateLatLng(mpStart, route.knownPoints, 'lng');
                endLat = this.interpolateLatLng(mpEnd, route.knownPoints, 'lat');
                endLng = this.interpolateLatLng(mpEnd, route.knownPoints, 'lng');
            } else {
                // Fallback to simple linear interpolation
                const totalMpRange = route.mpRange.end - route.mpRange.start;
                const startRatio = (mpStart - route.mpRange.start) / totalMpRange;
                const endRatio = (mpEnd - route.mpRange.start) / totalMpRange;

                startLat = route.startLat + (route.endLat - route.startLat) * startRatio;
                startLng = route.startLng + (route.endLng - route.startLng) * startRatio;
                endLat = route.startLat + (route.endLat - route.startLat) * endRatio;
                endLng = route.startLng + (route.endLng - route.startLng) * endRatio;
            }

            // Create multiple points for smooth line
            const steps = Math.max(2, Math.abs(mpEnd - mpStart));
            for (let i = 0; i <= steps; i++) {
                const ratio = i / steps;
                const lat = startLat + (endLat - startLat) * ratio;
                const lng = startLng + (endLng - startLng) * ratio;
                coords.push([lat, lng]);
            }
        } else {
            // Fallback to simple interpolation
            const steps = Math.max(2, Math.abs(mpEnd - mpStart));
            for (let i = 0; i <= steps; i++) {
                const ratio = i / steps;
                const lat = route.startLat + (route.endLat - route.startLat) * ratio;
                const lng = route.startLng + (route.endLng - route.startLng) * ratio;
                coords.push([lat, lng]);
            }
        }

        return coords;
    }

RoadWeatherMap.prototype.interpolateLatLng = function(targetMp, knownPoints, coordType) {
        // Sort points by milepost
        const sortedPoints = knownPoints.sort((a, b) => a.mp - b.mp);

        // If target is outside the range, extrapolate
        if (targetMp <= sortedPoints[0].mp) {
            return sortedPoints[0][coordType];
        }
        if (targetMp >= sortedPoints[sortedPoints.length - 1].mp) {
            return sortedPoints[sortedPoints.length - 1][coordType];
        }

        // Find the two points to interpolate between
        for (let i = 0; i < sortedPoints.length - 1; i++) {
            const point1 = sortedPoints[i];
            const point2 = sortedPoints[i + 1];

            if (targetMp >= point1.mp && targetMp <= point2.mp) {
                // Linear interpolation
                const ratio = (targetMp - point1.mp) / (point2.mp - point1.mp);
                return point1[coordType] + (point2[coordType] - point1[coordType]) * ratio;
            }
        }

        // Fallback (should not reach here)
        return sortedPoints[0][coordType];
    }

// Removed duplicate clearLayers method - using instance method instead

// TrafficEventsManager class moved to /public/js/roads/TrafficEventsManager.js

let trafficEventsManager;

// Route conditions functions moved to /public/js/roads/RouteConditions.js


// Utility functions moved to /public/js/roads/utils.js

// Units Toggle Functionality
