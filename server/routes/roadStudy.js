import express from 'express';
import fs from 'fs';
import crypto from 'crypto';

const COOKIE_NAME = 'basinwx_road_study';
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 120;

function parseCookies(header = '') {
    return Object.fromEntries(
        header.split(';')
            .map(item => item.trim())
            .filter(Boolean)
            .map(item => {
                const separator = item.indexOf('=');
                if (separator < 0) return [item, ''];
                const name = item.slice(0, separator);
                try {
                    return [name, decodeURIComponent(item.slice(separator + 1))];
                } catch {
                    return [name, ''];
                }
            })
    );
}

function safeSecretEqual(left, right) {
    const leftBuffer = Buffer.from(String(left || ''));
    const rightBuffer = Buffer.from(String(right || ''));
    return leftBuffer.length === rightBuffer.length
        && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function sameOrigin(req) {
    const origin = req.get('origin');
    if (!origin) return true;
    try {
        return new URL(origin).host === req.get('host');
    } catch {
        return false;
    }
}

function setSessionCookie(req, res, token) {
    const forwardedProto = req.get('x-forwarded-proto');
    const secure = req.secure || forwardedProto === 'https';
    const attributes = [
        `${COOKIE_NAME}=${encodeURIComponent(token)}`,
        'Path=/api/road-study',
        'HttpOnly',
        'SameSite=Strict',
        'Max-Age=2592000'
    ];
    if (secure) attributes.push('Secure');
    res.setHeader('Set-Cookie', attributes.join('; '));
}

export function createRoadStudyRouter({
    store,
    professionalCode = '',
    consentVersion = 'pending-review-v1',
    consentText = 'Approved participant notice has not been configured.',
    retentionText = 'The approved retention period has not been configured.',
    attributionText = 'Image attribution has not been configured.'
}) {
    const router = express.Router();
    const rateState = new Map();
    const rateSalt = crypto.randomBytes(32);

    router.use((req, res, next) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        if (!store) {
            return res.status(503).json({ error: 'Road-label study is not configured' });
        }
        const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
            .split(',')
            .at(-1)
            .trim();
        const rateKey = crypto.createHash('sha256').update(rateSalt).update(ip).digest('hex');
        const now = Date.now();
        let entry = rateState.get(rateKey);
        if (!entry || now - entry.startedAt >= RATE_WINDOW_MS) {
            entry = { startedAt: now, count: 0 };
            rateState.set(rateKey, entry);
        }
        entry.count += 1;
        if (rateState.size > 10_000) rateState.clear();
        if (entry.count > RATE_LIMIT) {
            return res.status(429).json({ error: 'Too many requests; please wait a moment' });
        }
        if (req.method !== 'GET' && !sameOrigin(req)) {
            return res.status(403).json({ error: 'Cross-origin study writes are not allowed' });
        }
        return next();
    });

    function authenticated(req, res, next) {
        const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
        const session = store.getSession(token);
        if (!session) {
            return res.status(401).json({ error: 'No active anonymous study session' });
        }
        req.roadStudySession = session;
        return next();
    }

    function sessionPayload(session) {
        const study = store.getStudy(session.studyId);
        return {
            studyId: session.studyId,
            cohort: session.cohort,
            completed: session.completed,
            continuationAvailable: (
                session.cohort === 'professional' && study?.status === 'active'
            ),
            progress: store.getProgress(session.participantId),
            assignment: session.completed
                ? null
                : store.getNextAssignment(session.participantId)
        };
    }

    router.get('/config', (req, res) => {
        const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
        const existingSession = store.getSession(token);
        const study = existingSession
            ? store.getStudy(existingSession.studyId)
            : store.getActiveStudy();
        if (!study) {
            return res.status(503).json({ error: 'No road-label study is currently open' });
        }
        return res.json({
            studyId: study.studyId,
            taxonomy: study.taxonomy,
            ratingsPerSession: 20,
            consentVersion,
            participantNotice: {
                consentText,
                retentionText,
                attributionText
            }
        });
    });

    router.post('/session', (req, res) => {
        try {
            if (req.body?.consent !== true) {
                return res.status(400).json({ error: 'Consent is required to participate' });
            }
            const cohort = req.body?.cohort === 'professional' ? 'professional' : 'public';
            if (
                cohort === 'professional'
                && (!professionalCode || !safeSecretEqual(req.body?.inviteCode, professionalCode))
            ) {
                return res.status(403).json({ error: 'Invalid professional invitation' });
            }
            const created = store.createSession({
                cohort,
                experience: String(req.body?.experience || 'prefer_not_to_say'),
                consentVersion
            });
            setSessionCookie(req, res, created.token);
            const session = store.getSession(created.token);
            return res.status(201).json(sessionPayload(session));
        } catch (error) {
            console.error('[RoadStudy] Session creation failed:', error.message);
            return res.status(400).json({ error: error.message });
        }
    });

    router.get('/session', authenticated, (req, res) => {
        res.json(sessionPayload(req.roadStudySession));
    });

    router.post('/vote', authenticated, (req, res) => {
        try {
            const progress = store.saveVote(req.roadStudySession.participantId, {
                assignmentId: String(req.body?.assignmentId || ''),
                labelClass: req.body?.labelClass ?? null,
                unableReason: req.body?.unableReason ?? null
            });
            const completed = progress.completed === progress.total;
            const study = store.getStudy(req.roadStudySession.studyId);
            return res.json({
                completed,
                continuationAvailable: (
                    req.roadStudySession.cohort === 'professional'
                    && study?.status === 'active'
                ),
                progress,
                assignment: completed
                    ? null
                    : store.getNextAssignment(req.roadStudySession.participantId)
            });
        } catch (error) {
            const conflict = error.message === 'Assignment was already submitted';
            return res.status(conflict ? 409 : 400).json({ error: error.message });
        }
    });

    router.post('/continue', authenticated, (req, res) => {
        try {
            const progress = store.addProfessionalContinuation(
                req.roadStudySession.participantId
            );
            return res.json({
                completed: false,
                continuationAvailable: true,
                progress,
                assignment: store.getNextAssignment(
                    req.roadStudySession.participantId
                )
            });
        } catch (error) {
            return res.status(400).json({ error: error.message });
        }
    });

    router.get('/image/:imageId', authenticated, (req, res) => {
        const imageId = String(req.params.imageId || '');
        if (!/^[a-f0-9]{24}$/.test(imageId)) {
            return res.status(404).end();
        }
        const imagePath = store.resolveAssignedImage(
            req.roadStudySession.participantId,
            imageId
        );
        if (!imagePath) return res.status(404).end();
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Content-Length', fs.statSync(imagePath).size);
        return fs.createReadStream(imagePath).pipe(res);
    });

    return router;
}
