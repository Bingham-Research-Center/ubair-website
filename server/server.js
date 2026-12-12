import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import path from 'path';
import { promises as fs } from 'fs';
import { fileURLToPath } from 'url';
import { createServer } from 'http';

// JRL - this is the data route
import dataUploadRoutes from './routes/dataUpload.js';
import roadWeatherRoutes, { setRoadWeatherService } from './routes/roadWeather.js';
import trafficEventsRoutes, { setTrafficEventsService } from './routes/trafficEvents.js';
import fireWeatherRoutes from './routes/fireWeather.js';
import fireRestrictionsRoutes from './routes/fireRestrictions.js';
import weatherAlertsRoutes from './routes/weatherAlerts.js';
import statusLightsRoutes, { setStatusLightServices } from './routes/statusLights.js';
import llmForecastRoutes from './routes/llmForecasts.js';
import weatherForecastRoutes from './routes/weatherForecast.js';
import clyfarForecastRoutes from './routes/clyfarForecast.js';
import monitoringRoutes from './routes/monitoring.js';
import BackgroundRefreshService from './backgroundRefresh.js';
import analyticsMiddleware, {
    flushVisitorsSync, getAnalyticsStats, getVisitorStats, handleEngagementBeacon
} from './middleware/analytics.js';
import { getPipelineStats } from './middleware/pipelineAnalytics.js';
import { getMonitor } from './monitoring/dataMonitor.js';
import ReportEmailService from './reportEmailService.js';
import { getOutlookMailer } from './outlookMailer.js';
import { envFileProblem, getIngestReadiness, processUser, seedLastUpload } from './ingestReadiness.js';
import { isKnownDataType } from './uploadPolicy.js';
import { getUploadIndex, removeLegacyFilelist } from './uploadIndex.js';
import { enableAttemptLog } from './monitoring/uploadAttempts.js';
import { generateOutlooksList } from './generateOutlooksList.js';
import {
    getPreviewSkipLog,
    initializeOutlookRefresh,
    isPreviewMode,
    startRuntimeBackgroundJobs
} from './startup/backgroundJobs.js';

const app = express();

// nginx terminates TLS on both boxes and proxies from loopback, appending the real client to
// X-Forwarded-For. Trusting loopback (and only loopback) makes req.ip that appended address:
// the rightmost hop, which a client cannot forge, rather than the first, which it can. Without
// this every request's req.ip was nginx itself, so analytics counted one visitor a day (#340).
// It also makes req.protocol honour X-Forwarded-Proto; nothing in the app reads it today.
app.set('trust proxy', 'loopback');
const PORT = process.env.PORT || 3000;
const previewMode = isPreviewMode();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Initialize background refresh service (includes camera analysis scheduler)
const backgroundRefresh = new BackgroundRefreshService();
const reportEmailService = new ReportEmailService({
    getStatusReport: () => getMonitor().getStatusReport(),
    getBackgroundStats: () => backgroundRefresh.getStats(),
    getCameraStats: () => backgroundRefresh.cameraAnalysisScheduler.getStats()
});

// Share service instances with routes so they use the background refresh's
// shared cache and rate limiter, rather than creating their own.
setRoadWeatherService(backgroundRefresh.roadWeatherService);
setTrafficEventsService(backgroundRefresh.trafficEventsService);
setStatusLightServices({
    roadWeather: backgroundRefresh.roadWeatherService,
    trafficEvents: backgroundRefresh.trafficEventsService
});

// gzip for anything compressible over 1 kB, when the browser accepts it. nginx in front
// compresses HTML only, so until 1.7.6 every JSON file went out whole: a 1.5 MB HRRR map run,
// or the 1.7 MB list of observation files, to each visitor. They shrink to about a tenth.
app.use(compression({ threshold: 1024 }));

// Only parse JSON for application/json content-type (skip multipart/form-data uploads).
//
// `limit` is stated explicitly at body-parser's own default rather than left implicit. Data
// uploads are multipart and go through multer (10 MB ceiling), so they never touch this
// parser; every JSON body the app legitimately receives is small. Leaving the limit invisible
// cost real time on 2026-08-25, when a 1.5 MB JSON probe of the upload path returned 500 and
// looked like a server fault instead of a body-size rejection.
app.use(express.json({ type: 'application/json', limit: '100kb' }));

// Analytics middleware (tracks page visits anonymously)
app.use(analyticsMiddleware);

// Routes in dataUpload.js will be prefixed with ...
app.use('/api', dataUploadRoutes);
app.use('/api', roadWeatherRoutes);
app.use('/api', trafficEventsRoutes);
app.use('/api', fireWeatherRoutes);
app.use('/api', fireRestrictionsRoutes);
app.use('/api', weatherAlertsRoutes);
app.use('/api', statusLightsRoutes);
app.use('/api', weatherForecastRoutes);
app.use('/api', clyfarForecastRoutes);
app.use('/api', llmForecastRoutes);
// Pipeline freshness/health for CHPC operators verifying their cron jobs.
app.use('/api', monitoringRoutes);
app.use('/api/static', express.static(path.join(__dirname, '../public/api/static')));

// Analytics endpoints
app.get('/api/analytics/stats', getAnalyticsStats);
app.get('/api/analytics/pipeline', getPipelineStats);
app.get('/api/analytics/visitors', getVisitorStats);
// Unauthenticated by necessity (called from every visitor's browser). Cap the body hard —
// the handler rate-limits per IP and validates every field, but there is no reason to parse
// more than a few hundred bytes here. navigator.sendBeacon sends a string body as
// text/plain, so that type must be parsed as JSON too, or every beacon is a 400.
app.post('/api/analytics/engagement',
    express.json({ limit: '2kb', type: ['application/json', 'text/plain'] }),
    handleEngagementBeacon);

// Single static files middleware with all headers
app.use('/public', express.static('public', {
    setHeaders: (res, path) => {
        if (path.endsWith('.js')) {
            res.setHeader('Content-Type', 'application/javascript');
            res.setHeader('Cache-Control', 'no-cache');
        }
    }
}));

// One icon for the whole site (docs/FAVICON-INSTALL-STEPS.md). Browsers ask for /favicon.ico
// and iOS for /apple-touch-icon.png at the site root whatever a page links to (#309).
const faviconDir = path.join(__dirname, '../public/images/favicons');
app.get('/favicon.ico', (req, res) => {
    res.sendFile(path.join(faviconDir, 'favicon.ico'), { maxAge: '1h' });
});
app.get(['/apple-touch-icon.png', '/apple-touch-icon-precomposed.png'], (req, res) => {
    res.sendFile(path.join(faviconDir, 'apple-touch-icon.png'), { maxAge: '1h' });
});

// Locally installed UI assets keep the roads map usable when public CDNs are slow or unavailable.
const vendorStaticOptions = { maxAge: '1h' };
app.use('/vendor/leaflet', express.static(
    path.join(__dirname, '../node_modules/leaflet/dist'),
    vendorStaticOptions
));
app.use('/vendor/leaflet.markercluster', express.static(
    path.join(__dirname, '../node_modules/leaflet.markercluster/dist'),
    vendorStaticOptions
));
app.use('/vendor/fontawesome', express.static(
    path.join(__dirname, '../node_modules/@fortawesome/fontawesome-free'),
    vendorStaticOptions
));

// HTML Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/index.html'));
});

app.get('/live_aq', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/live_aq.html'));
});

app.get('/forecast_outlooks', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/forecast_outlooks.html'));
});

app.get('/forecast_air_quality', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/forecast_air_quality.html'));
});

app.get('/forecast_weather', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/forecast_weather.html'));
});

app.get('/sports', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/sports.html'));
});

app.get('/roads', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/roads.html'));
});

app.get('/aviation', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/aviation.html'));
});

app.get('/fire', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/fire.html'));
});


app.get('/webcam-viewer', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/webcam-viewer.html'));
});

// The dedicated kiosk pages were retired on 2026-11-11 (parked at tag
// parked/pre-cleanup-2026-11-11). Their URLs go to the homepage so a wall screen still pointed
// at one keeps showing something; 302 so the target can change. Until 2.0.0 the target was
// "/?display=1", a parameter no script ever read: a display mode comes back with the code that
// draws it (#355), not as a flag in the address.
app.get(['/kiosk', '/kiosk-portrait', '/portrait-kiosk'], (req, res) => {
    res.redirect(302, '/');
});

app.get('/about', (req, res) => {
    res.sendFile(path.join(__dirname, '../views/about.html'));
});

// The About Clyfar and FAQ pages were merged into /about on 2026-11-12. Their old URLs still
// land somewhere useful; 302 so the targets can change if those pages come back.
app.get('/about/clyfar', (req, res) => res.redirect(302, '/about#clyfar'));
app.get('/about/faq', (req, res) => res.redirect(302, '/about'));

// NOTE: The legacy /api/filelist.json route was removed in 2026-04 — it
// served a deploy-time fossil (./public/api/static/filelist.json) that
// nothing ever regenerated, so it pinned operators to stale snapshots
// during diagnostics. Use /api/filelist/:dataType below (dynamic
// fs.readdir on the per-type directory) instead.
//
// A page that wants one file should not ask for this list: on .com the observations list is
// 99,000 names. GET /api/latest/:dataType?prefix= (below) names the newest file of a product
// (its .json, unless ?ext= names another ending), and ?prefix= here trims the list to one
// family of files before it is sent.

// A prefix is the start of a file name, nothing else.
const FILE_PREFIX_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
// The endings /api/latest can be asked for; .json when none is given.
const LATEST_EXTENSIONS = new Set(['.json', '.md', '.pdf', '.png']);

app.get('/api/filelist/:dataType', async (req, res) => {
    const { dataType } = req.params;
    // The name becomes part of a path, and Express decodes %2F inside it: "..%2F.." listed
    // public/ until 1.7.9. Only an upload directory is ever listed.
    if (!isKnownDataType(dataType)) {
        return res.status(404).json({ error: `No such dataType: ${String(dataType).slice(0, 40)}`, reason: 'unknown-dataType' });
    }
    const prefix = req.query.prefix === undefined ? '' : String(req.query.prefix);
    if (prefix !== '' && !FILE_PREFIX_RE.test(prefix)) {
        return res.status(400).json({ error: 'prefix must be the start of a file name' });
    }
    try {
        // Where the upload route writes: public/api/static under the working directory.
        const dataDir = path.join(getUploadIndex().staticRoot, dataType);
        const files = await fs.readdir(dataDir);
        const allowedFiles = files.filter(f => f.startsWith(prefix) && !f.startsWith('.')
            && (f.endsWith('.json') || f.endsWith('.md') || f.endsWith('.png') || f.endsWith('.pdf')));
        res.json(allowedFiles);
    } catch (error) {
        // A directory that was never created means "this producer has never uploaded here",
        // which is a 404, not a server fault. Collapsing both into 500 cost real diagnostic
        // time on linode-dev, where timeseries/llm_outlooks/images 500ed and read as broken
        // code rather than an idle dataType. Keep the two distinguishable.
        if (error.code === 'ENOENT') {
            return res.status(404).json({
                error: `No uploads received yet for ${dataType}`,
                dataType,
                reason: 'directory-missing'
            });
        }
        console.error(`filelist failed for ${dataType}:`, error);
        res.status(500).json({ error: `Failed to list files for ${dataType}` });
    }
});

// The newest file of one product, by the time stamp in its name: the answer every map and
// current-conditions panel needs before it can fetch anything. Answered from the upload index
// (server/uploadIndex.js), so it costs nothing however many files the directory holds.
// "No such file yet" is an ordinary answer (filename: null), not a 404 in a visitor's console.
app.get('/api/latest/:dataType', async (req, res) => {
    const { dataType } = req.params;
    if (!isKnownDataType(dataType)) {
        return res.status(404).json({ error: `No such dataType: ${String(dataType).slice(0, 40)}`, reason: 'unknown-dataType' });
    }
    const prefix = String(req.query.prefix ?? '');
    if (!FILE_PREFIX_RE.test(prefix)) {
        return res.status(400).json({ error: 'prefix is required: the file name up to its time stamp, e.g. map_obs_' });
    }
    // A product is a name and an ending: ?ext=.pdf asks for the newest PDF of that name.
    const ext = req.query.ext === undefined ? '.json' : String(req.query.ext);
    if (!LATEST_EXTENSIONS.has(ext)) {
        return res.status(400).json({ error: `ext must be one of ${[...LATEST_EXTENSIONS].join(', ')}` });
    }
    const index = getUploadIndex();
    await index.ready();
    const newest = index.latest(dataType, prefix, ext);
    res.set('Cache-Control', 'no-store').json({ dataType, prefix, filename: newest?.filename ?? null });
});

app.get('/api/live-observations', async (req, res) => {
    try {
        const index = getUploadIndex();
        await index.ready();
        const newest = index.latest('observations', 'map_obs_');
        if (!newest) {
            return res.status(404).json({ error: 'No observation files found' });
        }

        const latestFile = newest.filename;
        const data = await fs.readFile(path.join(index.staticRoot, 'observations', latestFile), 'utf8');
        const parsedData = JSON.parse(data);

        // Add metadata about the file
        res.json({
            timestamp: new Date().toISOString(),
            filename: latestFile,
            totalObservations: parsedData.length,
            data: parsedData
        });

    } catch (error) {
        console.error('Live observations error:', error);
        res.status(500).json({ error: 'Failed to fetch live observations' });
    }
});

// Create HTTP server
const server = createServer(app);
const isTestEnvironment = process.env.NODE_ENV === 'test';

if (!isTestEnvironment) {
    // A copy that cannot read .env has none of the secrets, so it must not hold the port. On
    // 2026-10-26 a leftover systemd unit started one as www-data ahead of pm2: every upload
    // answered 500 for a day while pm2's working copy crash-looped on EADDRINUSE behind it.
    // Exiting here hands the port to whichever correctly configured copy starts next.
    const envProblem = envFileProblem();
    if (envProblem) {
        console.error(`FATAL: ${envProblem} (running as ${processUser()} in ${process.cwd()}). ` +
            'Refusing to start: this is probably the wrong service or user.');
        process.exit(1);
    }

    // Nothing writes observations/filelist.json any more; a stale one must not be served.
    removeLegacyFilelist();
    // Read the upload directories once, in the background, and take "last upload" from the
    // newest file found so that a restart does not read as an outage.
    const uploadIndex = getUploadIndex();
    uploadIndex.ready().then(() => seedLastUpload(uploadIndex.newestReceivedAtMs()));
    // Upload attempts survive a restart: read back the last process's, append from now on.
    enableAttemptLog().then(({ loaded }) => {
        if (loaded > 0) console.log(`Upload attempts on record from before this start: ${loaded}`);
    });
    const ingest = getIngestReadiness();
    if (!ingest.ready && !previewMode) {
        console.error(`⚠️  Ingest not ready (running as ${processUser()}): ` +
            `${ingest.problems.join('; ')}. Every upload will fail.`);
    }

    server.listen(PORT, () => {
        console.log(`Server running at http://localhost:${PORT}`);
        console.log('Data upload API available at /api/data/upload/:dataType');
        console.log('');

        // Skip background jobs for preview instances (feature-branch worktrees)
        if (previewMode) {
            console.log(getPreviewSkipLog());
        } else {
            startRuntimeBackgroundJobs({ backgroundRefresh, reportEmailService, outlookMailer: getOutlookMailer() });
        }
    });
}

let isShuttingDown = false;
const shutdown = async (signal, options = {}) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log(`\nReceived ${signal}. Shutting down services...`);

    // Before anything async: pm2 sends SIGKILL 1.6 s after SIGINT by default.
    flushVisitorsSync();

    const shutdownContext = {
        signal,
        reason: options.reason || 'graceful_shutdown',
        pid: process.pid,
        uptimeSeconds: Math.round(process.uptime()),
        exitCode: options.exitCode ?? 0
    };

    if (options.error) {
        shutdownContext.error = options.error.stack || options.error.message || String(options.error);
    }

    try {
        await Promise.race([
            reportEmailService.sendShutdownNotification(shutdownContext),
            new Promise((resolve) => setTimeout(resolve, 4000))
        ]);
    } catch (error) {
        console.error(`Failed to send shutdown report email: ${error.message}`);
    }

    reportEmailService.stop();
    getOutlookMailer().stop();
    backgroundRefresh.stop();

    server.close(() => {
        console.log('Server shutdown complete');
        process.exit(options.exitCode ?? 0);
    });

    setTimeout(() => {
        console.error('Forced shutdown after timeout');
        process.exit(1);
    }, 10000).unref();
};

if (!isTestEnvironment) {
    process.on('SIGINT', () => {
        void shutdown('SIGINT', { reason: 'interrupt_signal', exitCode: 0 });
    });

    process.on('SIGTERM', () => {
        void shutdown('SIGTERM', { reason: 'terminate_signal', exitCode: 0 });
    });

    process.on('uncaughtException', (error) => {
        console.error('Uncaught exception:', error);
        void shutdown('uncaughtException', {
            reason: 'uncaught_exception',
            error,
            exitCode: 1
        });
    });

    process.on('unhandledRejection', (reason) => {
        const rejectionError = reason instanceof Error ? reason : new Error(String(reason));
        console.error('Unhandled rejection:', rejectionError);
        void shutdown('unhandledRejection', {
            reason: 'unhandled_rejection',
            error: rejectionError,
            exitCode: 1
        });
    });
}

// Error handling middleware.
//
// body-parser raises typed errors for things the *client* got wrong — an oversized body,
// malformed JSON. Answering those with 500 plus a stack dump is wrong twice: the caller is
// told the server broke when in fact their request was rejected, and pm2's error log fills
// with stack traces for routine client noise. Keep 500 for genuine faults only.
app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err?.type === 'entity.too.large') {
        return res.status(413).json({
            error: 'Request body too large',
            limit: err.limit,
            length: err.length,
            hint: 'Data uploads use multipart/form-data on /api/upload/:dataType, not a JSON body.'
        });
    }

    if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err)) {
        return res.status(400).json({ error: 'Malformed JSON body' });
    }

    console.error(err.stack);
    res.status(500).send('Something broke!');
});

async function checkDirectoryStructure() {
    const dirs = [
        '../../public/css',
        '../../public/api/static',
        '../../public/api/static/outlooks',
        '../../public/api/static/observations',
        '../../public/api/static/metadata',
        '../../public/content',
        '../../public/images',
        '../../public/js',
        '../../public/partials',
    ];

    for (const dir of dirs) {
        try {
            await fs.access(path.join(__dirname, dir));
        } catch {
            await fs.mkdir(path.join(__dirname, dir), { recursive: true });
        }
    }
}

// Update the server startup and intervals
if (!isTestEnvironment) {
    checkDirectoryStructure()
        .then(async () => {
            await initializeOutlookRefresh({
                generateOutlooksList,
                env: process.env
            });
        })
        .catch(err => {
            console.error('Failed to verify directory structure:', err);
            process.exit(1);
        });
}

export { server };
export default app;
