/**
 * Utility Functions for Road Weather Map
 * Pure utility functions with no dependencies
 * Extracted from roads.js as part of refactoring
 */

/**
 * Escape user-controlled text before inserting into HTML templates
 * @param {*} value - Any value to escape
 * @returns {string} HTML-escaped string
 */
function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Restrict dynamic class token values
 * @param {*} value - Candidate token value
 * @param {string} fallback - Fallback token when value is invalid
 * @returns {string} Sanitized class token
 */
function sanitizeClassToken(value, fallback = 'unknown') {
    const token = String(value ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    return token || fallback;
}

/**
 * Restrict dynamic identifier values used in inline handlers
 * @param {*} value - Candidate identifier value
 * @param {string} fallback - Fallback when value is invalid
 * @returns {string} Sanitized identifier
 */
function sanitizeIdentifier(value, fallback = '') {
    const identifier = String(value ?? '').replace(/[^A-Za-z0-9_-]/g, '');
    return identifier || fallback;
}

/**
 * Validate and sanitize hex color strings
 * @param {*} value - Candidate color string
 * @param {string} fallback - Fallback color when value is invalid
 * @returns {string} Sanitized hex color or fallback
 */
function sanitizeHexColor(value, fallback = '#6c757d') {
    if (typeof value !== 'string') return fallback;
    const trimmed = value.trim();
    if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) return trimmed;
    return fallback;
}

/** Choose a bundled Font Awesome icon instead of the feed's emoji displayIcon. */
function getTrafficEventIconClass(event) {
    const type = String(event.eventType || '').toLowerCase();
    const category = String(event.eventCategory || '').toLowerCase();
    if (event.isFullClosure || type === 'closures') return 'fas fa-ban';
    if (type === 'accidentsandincidents') return 'fas fa-car-crash';
    if (type === 'roadwork' || category.includes('construction')) return 'fas fa-hard-hat';
    if (category.includes('weather')) return 'fas fa-cloud-rain';
    if (category.includes('maintenance')) return 'fas fa-wrench';
    return 'fas fa-exclamation-triangle';
}

/**
 * Restrict dynamic URLs to http/https
 * @param {*} value - Candidate URL
 * @param {string} fallback - Fallback URL when value is invalid
 * @returns {string} Sanitized absolute URL or fallback
 */
function sanitizeHttpUrl(value, fallback = '') {
    if (typeof value !== 'string' || value.trim() === '') return fallback;
    try {
        const url = new URL(value, window.location.origin);
        if (url.protocol === 'http:' || url.protocol === 'https:') {
            return url.href;
        }
    } catch (error) {
        // Ignore invalid URLs and return fallback
    }
    return fallback;
}

/**
 * Calculate distance between two lat/lng coordinates using Haversine formula
 * @param {number} lat1 - First point latitude
 * @param {number} lng1 - First point longitude
 * @param {number} lat2 - Second point latitude
 * @param {number} lng2 - Second point longitude
 * @returns {number} Distance in miles
 */
function calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 3959; // Earth's radius in miles
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

/**
 * UDOT's event type in words: "accidentsAndIncidents" is "Accidents and incidents". The card
 * and the map's popup each split it their own way and printed "accidents And Incidents".
 */
function formatEventType(value) {
    const words = String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Build a compact route-level incident summary. Full event details remain in
 * the Travel Advisories section to avoid repeating long descriptions.
 */
function createRouteIncidentSummary(routeName, events) {
    const safeRouteName = escapeHtml(routeName);
    if (!Array.isArray(events) || events.length === 0) {
        return `
            <div class="route-incidents">
                <div class="route-incident-summary none">
                    <span class="no-incidents">No current incidents reported on ${safeRouteName}</span>
                </div>
            </div>
        `;
    }

    const firstEvent = events[0];
    const eventType = formatEventType(firstEvent.eventType) || 'Incident';
    const rawDescription = firstEvent.description || firstEvent.message || 'Details available below';
    const shortDescription = rawDescription.length > 120
        ? `${rawDescription.slice(0, 117).trimEnd()}…`
        : rawDescription;

    return `
        <div class="route-incidents">
            <div class="route-incident-summary">
                <span class="incident-summary-count">
                    <i class="fas fa-exclamation-triangle" aria-hidden="true"></i>
                    ${events.length} active
                </span>
                <span class="incident-summary-text">
                    <strong>${escapeHtml(eventType)}:</strong> ${escapeHtml(shortDescription)}
                </span>
                <span class="data-source">${escapeHtml(formatUDOTReportAge(firstEvent))}</span>
                <a class="incident-details-link" href="#travel-advisories">View details</a>
            </div>
        </div>
    `;
}

function formatRoadReportTime(value) {
    if (value === null || value === undefined || value === '') return null;
    const time = new Date(value);
    if (!Number.isFinite(time.getTime())) return null;
    return new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Denver', year: 'numeric', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
    }).format(time);
}

function formatUDOTReportAge(record) {
    const source = record.cached ? 'Cached UDOT report' : 'UDOT report';
    const timestamp = formatRoadReportTime(record.lastUpdated || record.retrievedAt);
    if (!timestamp) return `${source}; update time unavailable`;
    return `${source}; ${record.lastUpdated ? 'updated' : 'retrieved'} ${timestamp}`;
}

function averageReportedTemperature(stations) {
    const temperatures = stations.map(station => parseFloat(station.airTemperature)).filter(Number.isFinite);
    return temperatures.length ? Math.round(temperatures.reduce((sum, value) => sum + value, 0) / temperatures.length) : '--';
}

/**
 * Display route conditions in a container
 * @param {HTMLElement} container - Container element to render into
 * @param {Object} data - Route data object
 */
function displayRouteConditions(container, data) {
    const { routeName, stations, events, cities } = data;

    // Calculate metrics
    const avgTemp = averageReportedTemperature(stations);

    const surfaceCondition = determineSurfaceCondition(stations);
    const incidentCount = events.length;
    const travelStatus = determineTravelStatus(stations, events);

    const html = `
        <div class="route-summary">
            <div class="route-metric temperature">
                <div class="metric-value">${avgTemp !== '--' ? unitsSystem.formatTemperature(avgTemp) : `--${unitsSystem.getTempUnit()}`}</div>
                <div class="metric-label">Air Temperature</div>
            </div>

            <div class="route-metric surface">
                <div class="metric-value">${surfaceCondition.text}</div>
                <div class="metric-label">Surface Condition</div>
            </div>

            <div class="route-metric incidents">
                <div class="metric-value">${incidentCount}</div>
                <div class="metric-label">Active Incidents</div>
            </div>

            <div class="route-metric travel-time">
                <div class="metric-value">${travelStatus.text}</div>
                <div class="metric-label">Travel Status</div>
            </div>
        </div>

        ${createRouteIncidentSummary(routeName, events)}
    `;

    container.innerHTML = html;
}

/**
 * Determine surface condition based on station temperatures
 * @param {Array} stations - Array of weather station data
 * @returns {Object} Surface condition with text, status, and statusText
 */
function determineSurfaceCondition(stations) {
    if (!stations.length) return { text: 'Unknown', status: 'caution', statusText: 'No Data' };

    const surfaceTemps = stations
        .map(s => parseFloat(s.surfaceTemp))
        .filter(temp => !isNaN(temp));

    if (!surfaceTemps.length) return { text: 'Unknown', status: 'caution', statusText: 'No Data' };

    const avgSurfaceTemp = surfaceTemps.reduce((sum, temp) => sum + temp, 0) / surfaceTemps.length;

    if (avgSurfaceTemp <= 32) {
        return { text: 'Icy', status: 'poor', statusText: 'Hazardous' };
    } else if (avgSurfaceTemp <= 40) {
        return { text: 'Cold', status: 'caution', statusText: 'Caution' };
    } else {
        return { text: 'Clear', status: 'good', statusText: 'Normal' };
    }
}

/**
 * Determine travel status based on conditions and events
 * @param {Array} stations - Array of weather station data
 * @param {Array} events - Array of traffic events
 * @returns {Object} Travel status with text, status, and statusText
 */
function determineTravelStatus(stations, events) {
    const hasIncidents = events.length > 0;
    const surfaceCondition = determineSurfaceCondition(stations);

    if (surfaceCondition.status === 'poor' || hasIncidents) {
        return { text: 'Caution', status: 'caution', statusText: 'Alert' };
    } else if (surfaceCondition.status === 'caution') {
        return { text: 'Monitor', status: 'caution', statusText: 'Watch' };
    } else {
        return { text: 'Normal', status: 'good', statusText: 'Clear' };
    }
}

/**
 * Get status class for temperature
 * @param {number|string} temp - Temperature value
 * @returns {string} Status class (good, caution, poor)
 */
function getTemperatureStatus(temp) {
    if (temp === '--') return 'caution';
    if (temp <= 32) return 'poor';
    if (temp <= 40) return 'caution';
    return 'good';
}

/**
 * Get human-readable temperature status text
 * @param {number|string} temp - Temperature value
 * @returns {string} Status text
 */
function getTemperatureStatusText(temp) {
    if (temp === '--') return 'No Data';
    if (temp <= 32) return 'Freezing';
    if (temp <= 40) return 'Cold';
    return 'Mild';
}

/**
 * Display error state in a container
 * @param {HTMLElement} container - Container element
 * @param {string} message - Error message to display
 */
function displayErrorState(container, message) {
    container.innerHTML = `
        <div class="conditions-loading">
            <i class="fas fa-exclamation-triangle"></i>
            <p>${escapeHtml(message)}</p>
        </div>
    `;
}

/**
 * Runs `tick` every `ms` while the tab is in view, and returns the timer. A hidden tab asks
 * the site for nothing; when it is looked at again, a tick that came due meanwhile runs at once.
 */
function everyWhileVisible(tick, ms) {
    let last = Date.now();
    const run = () => {
        last = Date.now();
        tick();
    };
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && Date.now() - last >= ms) run();
    });
    return setInterval(() => { if (!document.hidden) run(); }, ms);
}
