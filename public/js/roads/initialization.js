/**
 * Initialization Module
 * Handles page initialization, units toggle, and smart refresh functions
 * Coordinates initialization of all road weather components
 * Extracted from roads.js as part of refactoring
 */

// Global map instance
let roadWeatherMap = null;

/**
 * Main initialization when page loads
 */
document.addEventListener('DOMContentLoaded', function() {
    // Prevent duplicate initialization
    if (roadWeatherMap) {
        console.warn('Road weather map already initialized, skipping...');
        return;
    }

    const mapElement = document.getElementById('road-map');
    if (!mapElement) {
        console.error('Road map element not found');
        return;
    }

    // Initialize the road weather map
    roadWeatherMap = new RoadWeatherMap('road-map', {
        center: [40.3033, -109.7],
        zoom: 10
    });

    // Make globally accessible for state management
    window.roadWeatherMap = roadWeatherMap;

    roadWeatherMap.init();

    // Set up state management after map initialization with a small delay. The map waits for
    // its box to have a size, so this waits for the map.
    setTimeout(function whenMapIsReady() {
        if (!roadWeatherMap.map) {
            setTimeout(whenMapIsReady, 100);
            return;
        }
        // Initialize auto-save functionality
        window.mapStateManager.initAutoSave(roadWeatherMap.map);

        // Restore state if coming back from webcam viewer
        if (window.mapStateManager.shouldRestoreState()) {
            console.log('Restoring map state from previous session');
            window.mapStateManager.restoreMapState(roadWeatherMap.map);
        }
    }, 100);

    // Update the condition cards with real data
    updateConditionCards();

    // Initialize the traffic events manager
    try {
        trafficEventsManager = new TrafficEventsManager();
    } catch (error) {
        console.error('Error initializing traffic events manager:', error);
    }

    // Initialize units toggle
    initializeUnitsToggle();

    // Initialize map reset control
    initializeMapReset();
});

/**
 * Restore the map to the standard Uintah Basin view.
 */
function initializeMapReset() {
    const resetButton = document.getElementById('reset-map-view');
    if (!resetButton) return;

    resetButton.addEventListener('click', () => {
        roadWeatherMap?.resetView();
    });
}

/**
 * Initialize the units toggle button
 * Sets up event listener for U.S./Metric switching
 */
function initializeUnitsToggle() {
    const unitsToggle = document.getElementById('units-toggle');
    const unitsLabel = document.getElementById('units-label');

    if (!unitsToggle || !unitsLabel) return;

    const updateUnitsLabel = () => {
        const currentSystem = unitsSystem.getSystemName();
        const nextSystem = currentSystem === 'Metric' ? 'U.S.' : 'Metric';
        unitsLabel.textContent = currentSystem;
        unitsToggle.setAttribute('aria-label', `Switch to ${nextSystem} units`);
    };

    updateUnitsLabel();

    // Add click handler
    unitsToggle.addEventListener('click', function() {
        // Toggle the units system
        const isMetric = unitsSystem.toggle();

        // Update button label
        updateUnitsLabel();

        // Refresh all displays that use units
        refreshUnitsDisplays();
    });
}

/**
 * Refresh all unit displays when units are toggled
 * Updates condition cards, routes, and map components
 */
function refreshUnitsDisplays() {
    // Refresh condition cards on the map
    updateConditionCards();

    // Smart refresh that uses cached data instead of reloading everything
    smartRefreshRoutes();
}

/**
 * Smart refresh that uses cached data instead of reloading everything
 * Prevents unnecessary API calls when toggling units
 */
async function smartRefreshRoutes() {
    // An open popup holds the old units; each popup's text is built when it next opens.
    if (window.roadWeatherMap && window.roadWeatherMap.map) {
        window.roadWeatherMap.map.closePopup();
    }

    // Get cached data (or refresh if needed)
    const data = await routeDataCache.getData();
    window.dispatchEvent(new CustomEvent('roads-route-data:updated', { detail: { data } }));
}
