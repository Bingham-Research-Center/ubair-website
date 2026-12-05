export const OUTLOOKS_REFRESH_INTERVAL_MS = 300000;

export function isPreviewMode(env = process.env) {
    return env.PREVIEW_MODE === 'true';
}

export function getPreviewSkipLog() {
    return 'PREVIEW_MODE=true — skipped background refresh, report emails, the outlook email and outlook list refresh.';
}

export function startRuntimeBackgroundJobs({
    backgroundRefresh,
    reportEmailService,
    outlookMailer,
    env = process.env
}) {
    if (isPreviewMode(env)) {
        return false;
    }

    backgroundRefresh.start();
    reportEmailService.start();
    // The sweep that sends a held outlook once its hold has run out (server/outlookMailer.js).
    // It starts only where OUTLOOK_EMAIL_ENABLED is on and configured, and says so itself.
    outlookMailer?.start();
    return true;
}

export async function initializeOutlookRefresh({
    generateOutlooksList,
    setIntervalFn = setInterval,
    env = process.env
}) {
    if (isPreviewMode(env)) {
        return false;
    }

    await generateOutlooksList();
    setIntervalFn(generateOutlooksList, OUTLOOKS_REFRESH_INTERVAL_MS);
    return true;
}
