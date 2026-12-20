import express from 'express';
import FireWeatherService from '../fireWeatherService.js';

const router = express.Router();
let fireWeatherService = new FireWeatherService();

export function setFireWeatherService(service) {
    fireWeatherService = service;
}

router.get('/fire-weather', async (req, res) => {
    try {
        const snapshot = await fireWeatherService.getBasinFireWeatherSnapshot();
        res.json(snapshot);
    } catch (error) {
        console.error('Error in /fire-weather endpoint:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to build fire weather snapshot',
            message: error.message
        });
    }
});

router.get('/fire-weather/alerts', async (req, res) => {
    try {
        const alerts = await fireWeatherService.fetchRedFlagAlerts();
        // null: the NWS could not be asked. That is not the same answer as "no alerts".
        if (alerts === null) {
            return res.status(503).json({
                success: false,
                status: 'unavailable',
                timestamp: new Date().toISOString(),
                alerts: null,
                error: 'National Weather Service alerts are unavailable right now'
            });
        }
        res.json({
            success: true,
            status: 'ok',
            timestamp: new Date().toISOString(),
            totalAlerts: alerts.length,
            alerts
        });
    } catch (error) {
        console.error('Error fetching fire alerts:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch fire alerts',
            message: error.message
        });
    }
});

router.get('/fire-weather/hotspots', async (req, res) => {
    try {
        const hotspots = await fireWeatherService.fetchFIRMSHotspots();
        res.json({
            success: true,
            timestamp: new Date().toISOString(),
            totalHotspots: hotspots.length,
            hotspots
        });
    } catch (error) {
        console.error('Error fetching FIRMS hotspots:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch FIRMS hotspots',
            message: error.message
        });
    }
});

export default router;
