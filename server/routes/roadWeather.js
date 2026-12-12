import express from 'express';
import RoadWeatherService from '../roadWeatherService.js';

const router = express.Router();
// Default instance for backwards compatibility
// Will be replaced by shared instance from server.js
let roadWeatherService = new RoadWeatherService();

// Allow setting the service instance (called from server.js)
export function setRoadWeatherService(service) {
    roadWeatherService = service;
}

router.get('/road-weather', async (req, res) => {
    try {
        const data = await roadWeatherService.getHeldRoadData();
        res.json(data);
    } catch (error) {
        console.error('Error in /road-weather endpoint:', error);
        res.status(503).json({
            status: 'unavailable',
            lastUpdated: roadWeatherService.lastRoadConditionsUpdate || null,
            error: 'Failed to fetch road weather data',
            segments: [],
            stations: [],
            cameras: []
        });
    }
});

router.get('/road-weather/camera-scheduler-status', (req, res) => {
    try {
        const scheduler = roadWeatherService.cameraAnalysisScheduler;
        if (!scheduler) {
            return res.status(503).json({
                success: false,
                error: 'Camera analysis scheduler is not available'
            });
        }

        const stats = scheduler.getStats();

        res.json({
            success: true,
            timestamp: new Date().toISOString(),
            warmRestore: {
                restoredDetectionsCount: stats.warmRestore?.restoredDetectionsCount ?? 0,
                restoredSnapshotAgeMinutes: stats.warmRestore?.restoredSnapshotAgeMinutes ?? null,
                restoredFromDisk: stats.warmRestore?.restoredFromDisk ?? false
            },
            scheduler: stats
        });
    } catch (error) {
        console.error('Error fetching camera scheduler status:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch camera scheduler status'
        });
    }
});

// Removed unused /road-weather/conditions endpoint

// Removed unused /road-weather/nws/:lat/:lon endpoint

router.get('/road-weather/forecast', async (req, res) => {
    try {
        const forecast = roadWeatherService.loadHRRRForecast();
        if (!forecast) {
            return res.status(404).json({
                success: false,
                error: 'No HRRR road forecast available'
            });
        }
        res.json({
            success: true,
            timestamp: new Date().toISOString(),
            forecast
        });
    } catch (error) {
        console.error('Error fetching HRRR road forecast:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch HRRR road forecast'
        });
    }
});

// Open-Meteo's readings at one of the roads page's own places, and nowhere else (#540).
router.get('/road-weather/openmeteo/:lat/:lon', async (req, res) => {
    try {
        const place = await roadWeatherService.readingPlace(req.params.lat, req.params.lon);
        if (place.refused) {
            return res.status(place.refused).json({
                error: place.refused === 400 ? 'Latitude and longitude must be plain numbers' : 'Not a place the roads page shows'
            });
        }
        const weather = await roadWeatherService.fetchOpenMeteoData(place.lat, place.lon);
        res.json(weather);
    } catch (error) {
        console.error('Error fetching Open-Meteo data:', error);
        res.status(500).json({
            error: 'Failed to fetch Open-Meteo data'
        });
    }
});

router.get('/road-weather/stations', async (req, res) => {
    try {
        const stations = await roadWeatherService.fetchUDOTWeatherStations();
        res.json(stations);
    } catch (error) {
        console.error('Error fetching weather stations:', error);
        res.status(500).json({
            status: 'unavailable',
            lastUpdated: null,
            error: 'Failed to fetch weather stations'
        });
    }
});

// Removed unused /road-weather/camera-detections endpoint

router.get('/road-weather/snow-plows', async (req, res) => {
    try {
        const plows = await roadWeatherService.fetchSnowPlows();
        res.json({
            success: true,
            timestamp: new Date().toISOString(),
            totalPlows: plows.length,
            activePlows: plows.filter(p => p.isActive).length,
            plows: plows
        });
    } catch (error) {
        console.error('Error fetching snow plows:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch snow plow data'
        });
    }
});

router.get('/road-weather/mountain-passes', async (req, res) => {
    try {
        const passes = await roadWeatherService.fetchMountainPasses();
        res.json({
            success: true,
            timestamp: new Date().toISOString(),
            totalPasses: passes.length,
            openPasses: passes.filter(p => p.status === 'open').length,
            closedPasses: passes.filter(p => p.status === 'closed').length,
            cautionPasses: passes.filter(p => ['caution', 'hazardous', 'windy'].includes(p.status)).length,
            passes: passes
        });
    } catch (error) {
        console.error('Error fetching mountain passes:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch mountain pass data'
        });
    }
});

router.get('/road-weather/rest-areas', async (req, res) => {
    try {
        const restAreas = await roadWeatherService.fetchUDOTRestAreas();
        res.json({
            success: true,
            timestamp: new Date().toISOString(),
            totalRestAreas: restAreas.length,
            restAreas: restAreas
        });
    } catch (error) {
        console.error('Error fetching rest areas:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch rest areas data'
        });
    }
});

export default router;
