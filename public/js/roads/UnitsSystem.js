/**
 * Units System for Science Mode Toggle
 * Handles conversion between U.S. and Metric units
 * Persists user preference in localStorage
 * Extracted from roads.js as part of refactoring
 */

// toFixed prints a small negative as "-0": 31.5 °F is -0.28 °C.
const fixedWithoutMinusZero = (value, digits) => value.toFixed(digits).replace(/^-(0(\.0+)?)$/, '$1');

/**
 * Class to manage unit system conversions (U.S. ↔ Metric). The switch says "U.S.", the
 * word the whole site uses (issue 552); "imperial" lives on only as the value kept in storage.
 */
class UnitsSystem {
    constructor() {
        // A browser that blocks storage throws on any read. The page then starts in U.S. units
        // and the switch works for the visit.
        try {
            this.isMetric = localStorage.getItem('unitsSystem') === 'metric';
        } catch {
            this.isMetric = false;
        }
        // Keep the kiosk's existing precision; the roads page uses whole degrees.
        this.temperatureDigits = document.body?.dataset.pageType === 'roads' ? 0 : 1;
    }

    /**
     * Format temperature with current unit system
     * @param {number|string} fahrenheit - Temperature in Fahrenheit
     * @returns {string} Formatted temperature string
     */
    formatTemperature(fahrenheit) {
        if (fahrenheit === '--' || fahrenheit === null || fahrenheit === undefined) return '--';
        const temp = parseFloat(fahrenheit);
        if (isNaN(temp)) return '--';

        if (this.isMetric) {
            const celsius = (temp - 32) * 5/9;
            return `${fixedWithoutMinusZero(celsius, this.temperatureDigits)}°C`;
        }
        return `${fixedWithoutMinusZero(temp, this.temperatureDigits)}°F`;
    }

    /**
     * Format temperature when input is in Celsius
     * @param {number|string} celsius - Temperature in Celsius
     * @returns {string} Formatted temperature string
     */
    formatTemperatureFromCelsius(celsius) {
        if (celsius === '--' || celsius === null || celsius === undefined) return '--';
        const temp = parseFloat(celsius);
        if (isNaN(temp)) return '--';

        if (this.isMetric) {
            return `${fixedWithoutMinusZero(temp, this.temperatureDigits)}°C`;
        }
        const fahrenheit = temp * 9/5 + 32;
        return `${fixedWithoutMinusZero(fahrenheit, this.temperatureDigits)}°F`;
    }

    /**
     * Format wind speed with current unit system
     * @param {number|string} mph - Wind speed in miles per hour
     * @returns {string} Formatted wind speed string
     */
    formatWindSpeed(mph) {
        if (mph === '--' || mph === null || mph === undefined) return '--';
        const speed = parseFloat(mph);
        if (isNaN(speed)) return '--';

        if (this.isMetric) {
            const kmh = speed * 1.60934;
            return `${kmh.toFixed(1)} km/h`;
        }
        return `${speed.toFixed(1)} mph`;
    }

    /**
     * Format wind speed when input is in km/h
     * @param {number|string} kmh - Wind speed in kilometers per hour
     * @returns {string} Formatted wind speed string
     */
    formatWindSpeedFromKmh(kmh) {
        if (kmh === '--' || kmh === null || kmh === undefined) return '--';
        const speed = parseFloat(kmh);
        if (isNaN(speed)) return '--';

        if (this.isMetric) {
            return `${speed.toFixed(1)} km/h`;
        }
        const mph = speed / 1.60934;
        return `${mph.toFixed(1)} mph`;
    }

    /**
     * Format precipitation rate when input is in millimeters per hour
     * @param {number|string} mmPerHour - Precipitation rate in mm/hr
     * @returns {string} Formatted precipitation rate
     */
    formatPrecipitationRateFromMm(mmPerHour) {
        if (mmPerHour === '--' || mmPerHour === null || mmPerHour === undefined) return '--';
        const rate = parseFloat(mmPerHour);
        if (isNaN(rate)) return '--';

        if (this.isMetric) {
            return `${rate.toFixed(1)} mm/hr`;
        }
        const inchesPerHour = rate / 25.4;
        return `${inchesPerHour.toFixed(2)} in/hr`;
    }

    /**
     * Format visibility with current unit system
     * @param {number|string} miles - Visibility in miles
     * @returns {string} Formatted visibility string
     */
    formatVisibility(miles) {
        if (miles === '--' || miles === null || miles === undefined) return '--';
        const vis = parseFloat(miles);
        if (isNaN(vis)) return '--';

        if (this.isMetric) {
            const km = vis * 1.60934;
            return `${km.toFixed(1)} km`;
        }
        return `${vis.toFixed(1)} mi`;
    }

    /**
     * Format visibility when input is in kilometers
     * @param {number|string} km - Visibility in kilometers
     * @returns {string} Formatted visibility string
     */
    formatVisibilityFromKm(km) {
        if (km === '--' || km === null || km === undefined) return '--';
        const vis = parseFloat(km);
        if (isNaN(vis)) return '--';

        if (this.isMetric) {
            return `${vis.toFixed(1)} km`;
        }
        const miles = vis / 1.60934;
        return `${miles.toFixed(1)} mi`;
    }

    /**
     * Format visibility when input is in meters
     * @param {number|string} meters - Visibility in meters
     * @returns {string} Formatted visibility string
     */
    formatVisibilityFromMeters(meters) {
        if (meters === '--' || meters === null || meters === undefined) return '--';
        const vis = parseFloat(meters);
        if (isNaN(vis)) return '--';

        const km = vis / 1000;
        return this.formatVisibilityFromKm(km);
    }

    /**
     * Format a distance along the ground
     * @param {number|string} miles - Distance in miles
     * @param {number} [digits=1] - Decimal places at most; 0 for a round limit ("within 16 km")
     * @returns {string} Formatted distance, with no trailing ".0"
     */
    formatDistance(miles, digits = 1) {
        const distance = parseFloat(miles);
        if (isNaN(distance)) return '--';
        return this.isMetric
            ? `${Number((distance * 1.60934).toFixed(digits))} km`
            : `${Number(distance.toFixed(digits))} mi`;
    }

    /**
     * Toggle between U.S. and Metric systems
     * @returns {boolean} New metric state (true = metric, false = U.S.)
     */
    toggle() {
        this.isMetric = !this.isMetric;
        try {
            localStorage.setItem('unitsSystem', this.isMetric ? 'metric' : 'imperial');
        } catch {
            // Storage is blocked or full: the choice lasts for this visit.
        }
        return this.isMetric;
    }

    /**
     * Get current system name
     * @returns {string} "Metric" or "U.S.", as the switch prints it
     */
    getSystemName() {
        return this.isMetric ? 'Metric' : 'U.S.';
    }

    /**
     * Get temperature unit symbol
     * @returns {string} "°C" or "°F"
     */
    getTempUnit() {
        return this.isMetric ? '°C' : '°F';
    }

    /**
     * Get wind speed unit
     * @returns {string} "km/h" or "mph"
     */
    getWindUnit() {
        return this.isMetric ? 'km/h' : 'mph';
    }

    /**
     * Get visibility unit
     * @returns {string} "km" or "mi"
     */
    getVisibilityUnit() {
        return this.isMetric ? 'km' : 'mi';
    }
}

// Global units system instance - used throughout the application
const unitsSystem = new UnitsSystem();
