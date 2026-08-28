import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export const ROAD_SURFACE_CLASSES = [
    'dry',
    'wet',
    'light_snow',
    'moderate_snow',
    'heavy_snow'
];

export const UNABLE_REASONS = [
    'obstructed',
    'poor_visibility',
    'road_not_visible',
    'corrupt'
];

const COHORTS = ['public', 'professional'];
const EXPERIENCE_CATEGORIES = [
    'regular_driver',
    'occasional_driver',
    'transportation',
    'road_weather',
    'prefer_not_to_say'
];

function utcNow() {
    return new Date().toISOString();
}

function timingSafeEqual(left, right) {
    const leftBuffer = Buffer.from(String(left));
    const rightBuffer = Buffer.from(String(right));
    return leftBuffer.length === rightBuffer.length
        && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function tokenHash(secret, token) {
    return crypto.createHmac('sha256', secret).update(token).digest('hex');
}

function validateManifest(manifest) {
    if (
        !manifest
        || manifest.schema_version !== 1
        || typeof manifest.study_id !== 'string'
        || !/^[A-Za-z0-9_-]+$/.test(manifest.study_id)
    ) {
        throw new Error('Unsupported road-study manifest');
    }
    const classes = manifest.taxonomy?.classes?.map(item => item.id);
    if (JSON.stringify(classes) !== JSON.stringify(ROAD_SURFACE_CLASSES)) {
        throw new Error('Manifest must use the road_surface_v1 five-class taxonomy');
    }
    if (!Array.isArray(manifest.images) || manifest.images.length < 20) {
        throw new Error('Manifest must contain at least 20 study images');
    }
    const imageIds = new Set();
    for (const image of manifest.images) {
        if (!/^[a-f0-9]{24}$/.test(image.image_id) || imageIds.has(image.image_id)) {
            throw new Error(`Invalid or duplicate image_id: ${image.image_id}`);
        }
        imageIds.add(image.image_id);
        if (!ROAD_SURFACE_CLASSES.includes(image.owner_label)) {
            throw new Error(`Invalid owner label for ${image.image_id}`);
        }
        if (!/^[a-f0-9]{24}\.jpg$/.test(image.filename)) {
            throw new Error(`Invalid study filename: ${image.filename}`);
        }
        if (!/^[a-f0-9]{64}$/.test(image.sha256)) {
            throw new Error(`Invalid image checksum: ${image.image_id}`);
        }
    }
    const expectedAnchors = 20;
    const anchorCount = manifest.images.filter(image => image.is_anchor).length;
    if (anchorCount !== expectedAnchors) {
        throw new Error(
            `Manifest must contain ${expectedAnchors} shared professional anchors`
        );
    }
}

export class RoadStudyStore {
    constructor({ dataDir, sessionSecret, now = utcNow }) {
        if (!dataDir || !sessionSecret) {
            throw new Error('RoadStudyStore requires dataDir and sessionSecret');
        }
        this.dataDir = path.resolve(dataDir);
        this.sessionSecret = sessionSecret;
        this.now = now;
        fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
        fs.chmodSync(this.dataDir, 0o700);
        this.databasePath = path.join(this.dataDir, 'road-study.sqlite');
        this.db = new DatabaseSync(this.databasePath);
        this.db.exec('PRAGMA journal_mode=WAL');
        this.db.exec('PRAGMA synchronous=FULL');
        this.db.exec('PRAGMA foreign_keys=ON');
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS studies (
                study_id TEXT PRIMARY KEY,
                schema_version INTEGER NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('draft','active','closed')),
                taxonomy_json TEXT NOT NULL,
                manifest_json TEXT NOT NULL,
                imported_at_utc TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS images (
                study_id TEXT NOT NULL REFERENCES studies(study_id),
                image_id TEXT NOT NULL,
                filename TEXT NOT NULL,
                owner_label TEXT NOT NULL,
                is_difficult INTEGER NOT NULL,
                is_anchor INTEGER NOT NULL,
                camera_group TEXT NOT NULL,
                sha256 TEXT NOT NULL,
                selection_order INTEGER NOT NULL,
                PRIMARY KEY(study_id, image_id)
            );
            CREATE TABLE IF NOT EXISTS participants (
                participant_id TEXT PRIMARY KEY,
                study_id TEXT NOT NULL REFERENCES studies(study_id),
                cohort TEXT NOT NULL CHECK(cohort IN ('public','professional')),
                experience TEXT NOT NULL,
                consent_version TEXT NOT NULL,
                token_hash TEXT NOT NULL UNIQUE,
                created_at_utc TEXT NOT NULL,
                last_seen_at_utc TEXT NOT NULL,
                completed_at_utc TEXT
            );
            CREATE TABLE IF NOT EXISTS assignments (
                assignment_id TEXT PRIMARY KEY,
                participant_id TEXT NOT NULL REFERENCES participants(participant_id),
                image_id TEXT NOT NULL,
                position INTEGER NOT NULL,
                is_repeat INTEGER NOT NULL DEFAULT 0,
                repeat_of_assignment_id TEXT,
                label_class TEXT,
                unable_reason TEXT,
                assigned_at_utc TEXT NOT NULL,
                voted_at_utc TEXT,
                UNIQUE(participant_id, position)
            );
            CREATE INDEX IF NOT EXISTS assignments_image_idx
                ON assignments(image_id, is_repeat, label_class);
            CREATE INDEX IF NOT EXISTS assignments_participant_idx
                ON assignments(participant_id, position);
        `);
        for (const databaseFile of [
            this.databasePath,
            `${this.databasePath}-wal`,
            `${this.databasePath}-shm`
        ]) {
            if (fs.existsSync(databaseFile)) fs.chmodSync(databaseFile, 0o600);
        }
    }

    close() {
        this.db.close();
    }

    importBundle(bundleDir) {
        const bundle = path.resolve(bundleDir);
        const manifestPath = path.join(bundle, 'manifest.json');
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        validateManifest(manifest);
        if (this.db.prepare('SELECT 1 FROM studies WHERE study_id=?').get(manifest.study_id)) {
            throw new Error(`Study already imported: ${manifest.study_id}`);
        }

        const studiesRoot = path.join(this.dataDir, 'studies');
        const finalStudyDirectory = path.join(studiesRoot, manifest.study_id);
        const temporaryStudyDirectory = path.join(
            studiesRoot, `.import-${manifest.study_id}-${crypto.randomUUID()}`
        );
        if (fs.existsSync(finalStudyDirectory)) {
            throw new Error(`Study files already exist: ${manifest.study_id}`);
        }
        const destination = path.join(temporaryStudyDirectory, 'images');
        fs.mkdirSync(destination, { recursive: true, mode: 0o700 });
        try {
            for (const image of manifest.images) {
                const source = path.join(bundle, 'images', image.filename);
                const bytes = fs.readFileSync(source);
                const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
                if (!timingSafeEqual(checksum, image.sha256)) {
                    throw new Error(`Checksum mismatch for ${image.filename}`);
                }
                fs.copyFileSync(
                    source,
                    path.join(destination, image.filename),
                    fs.constants.COPYFILE_EXCL
                );
                fs.chmodSync(path.join(destination, image.filename), 0o600);
            }
            fs.renameSync(temporaryStudyDirectory, finalStudyDirectory);
        } catch (error) {
            fs.rmSync(temporaryStudyDirectory, { recursive: true, force: true });
            throw error;
        }

        let transactionStarted = false;
        try {
            this.db.exec('BEGIN IMMEDIATE');
            transactionStarted = true;
            this.db.prepare(`
                INSERT INTO studies(
                    study_id, schema_version, status, taxonomy_json,
                    manifest_json, imported_at_utc
                ) VALUES (?, ?, 'draft', ?, ?, ?)
            `).run(
                manifest.study_id,
                manifest.schema_version,
                JSON.stringify(manifest.taxonomy),
                JSON.stringify(manifest),
                this.now()
            );
            const insertImage = this.db.prepare(`
                INSERT INTO images(
                    study_id, image_id, filename, owner_label, is_difficult,
                    is_anchor, camera_group, sha256, selection_order
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);
            manifest.images.forEach((image, index) => {
                insertImage.run(
                    manifest.study_id,
                    image.image_id,
                    image.filename,
                    image.owner_label,
                    Number(Boolean(image.is_difficult)),
                    Number(Boolean(image.is_anchor)),
                    image.camera_group,
                    image.sha256,
                    index
                );
            });
            this.db.exec('COMMIT');
            transactionStarted = false;
        } catch (error) {
            if (transactionStarted) this.db.exec('ROLLBACK');
            fs.rmSync(finalStudyDirectory, { recursive: true, force: true });
            throw error;
        }
        return {
            studyId: manifest.study_id,
            images: manifest.images.length,
            anchors: manifest.images.filter(image => image.is_anchor).length
        };
    }

    activateStudy(studyId) {
        this.db.exec('BEGIN IMMEDIATE');
        try {
            this.db.prepare("UPDATE studies SET status='closed' WHERE status='active'").run();
            const result = this.db.prepare(
                "UPDATE studies SET status='active' WHERE study_id=?"
            ).run(studyId);
            if (result.changes !== 1) {
                throw new Error(`Unknown study: ${studyId}`);
            }
            this.db.exec('COMMIT');
        } catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }

    closeStudy(studyId) {
        const result = this.db.prepare(
            "UPDATE studies SET status='closed' WHERE study_id=?"
        ).run(studyId);
        if (result.changes !== 1) {
            throw new Error(`Unknown study: ${studyId}`);
        }
    }

    getActiveStudy() {
        const row = this.db.prepare(
            "SELECT study_id, taxonomy_json FROM studies WHERE status='active'"
        ).get();
        return row ? this.getStudy(row.study_id) : null;
    }

    getStudy(studyId) {
        const row = this.db.prepare(
            'SELECT study_id, taxonomy_json, status FROM studies WHERE study_id=?'
        ).get(studyId);
        if (!row) return null;
        const counts = this.db.prepare(`
            SELECT COUNT(*) AS images, SUM(is_anchor) AS anchors
            FROM images WHERE study_id=?
        `).get(row.study_id);
        return {
            studyId: row.study_id,
            status: row.status,
            taxonomy: JSON.parse(row.taxonomy_json),
            imageCount: Number(counts.images),
            anchorCount: Number(counts.anchors)
        };
    }

    createSession({ cohort, experience, consentVersion }) {
        if (!COHORTS.includes(cohort)) throw new Error('Invalid participant cohort');
        if (!EXPERIENCE_CATEGORIES.includes(String(experience))) {
            throw new Error('A valid experience category is required');
        }
        const study = this.getActiveStudy();
        if (!study) throw new Error('No road-label study is active');
        const participantId = crypto.randomUUID();
        const token = crypto.randomBytes(32).toString('base64url');
        const created = this.now();
        this.db.exec('BEGIN IMMEDIATE');
        try {
            this.db.prepare(`
                INSERT INTO participants(
                    participant_id, study_id, cohort, experience, consent_version,
                    token_hash, created_at_utc, last_seen_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
                participantId,
                study.studyId,
                cohort,
                String(experience),
                String(consentVersion),
                tokenHash(this.sessionSecret, token),
                created,
                created
            );
            this.#assignInitialBatch(participantId, cohort, study.studyId);
            this.db.exec('COMMIT');
        } catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
        return { token, participantId, studyId: study.studyId, cohort };
    }

    getSession(token) {
        if (!token) return null;
        const row = this.db.prepare(`
            SELECT participant_id, study_id, cohort, experience, completed_at_utc
            FROM participants WHERE token_hash=?
        `).get(tokenHash(this.sessionSecret, token));
        if (!row) return null;
        this.db.prepare(
            'UPDATE participants SET last_seen_at_utc=? WHERE participant_id=?'
        ).run(this.now(), row.participant_id);
        return {
            participantId: row.participant_id,
            studyId: row.study_id,
            cohort: row.cohort,
            experience: row.experience,
            completed: Boolean(row.completed_at_utc)
        };
    }

    #selectImages(studyId, cohort, anchorOnly, limit, excluded = []) {
        const excludedClause = excluded.length
            ? `AND i.image_id NOT IN (${excluded.map(() => '?').join(',')})`
            : '';
        const anchorClause = anchorOnly === true
            ? 'AND i.is_anchor=1'
            : anchorOnly === false ? 'AND i.is_anchor=0' : '';
        return this.db.prepare(`
            SELECT i.image_id, (
                SELECT COUNT(*)
                FROM assignments a
                JOIN participants p ON p.participant_id=a.participant_id
                WHERE a.image_id=i.image_id
                  AND a.is_repeat=0
                  AND p.study_id=i.study_id
                  AND p.cohort=?
                  AND (
                    a.voted_at_utc IS NOT NULL
                    OR unixepoch(a.assigned_at_utc) >= unixepoch('now', '-2 hours')
                  )
            ) AS assigned_count
            FROM images i
            WHERE i.study_id=? ${anchorClause} ${excludedClause}
            ORDER BY assigned_count ASC, i.selection_order ASC
            LIMIT ?
        `).all(cohort, studyId, ...excluded, limit).map(row => row.image_id);
    }

    #assignInitialBatch(participantId, cohort, studyId) {
        let uniqueImages;
        if (cohort === 'professional') {
            uniqueImages = this.#selectImages(studyId, cohort, true, 20);
        } else {
            const anchors = this.#selectImages(studyId, cohort, true, 2);
            const coverage = this.#selectImages(
                studyId, cohort, false, 16, anchors
            );
            uniqueImages = [...anchors, ...coverage];
        }
        const requiredUnique = cohort === 'professional' ? 20 : 18;
        if (uniqueImages.length < requiredUnique) {
            const fill = this.#selectImages(
                studyId,
                cohort,
                null,
                requiredUnique - uniqueImages.length,
                uniqueImages
            );
            uniqueImages.push(...fill);
        }
        if (uniqueImages.length < requiredUnique) {
            throw new Error(
                `Active study does not contain ${requiredUnique} assignable images`
            );
        }

        const insert = this.db.prepare(`
            INSERT INTO assignments(
                assignment_id, participant_id, image_id, position, is_repeat,
                repeat_of_assignment_id, assigned_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        const originalIds = [];
        uniqueImages.slice(0, requiredUnique)
            .forEach((imageId, index) => {
                const assignmentId = crypto.randomUUID();
                originalIds.push(assignmentId);
                insert.run(
                    assignmentId, participantId, imageId, index + 1, 0, null, this.now()
                );
            });
        if (cohort === 'public') {
            [4, 12].forEach((sourceIndex, repeatIndex) => {
                insert.run(
                    crypto.randomUUID(),
                    participantId,
                    uniqueImages[sourceIndex],
                    19 + repeatIndex,
                    1,
                    originalIds[sourceIndex],
                    this.now()
                );
            });
        }
    }

    getProgress(participantId) {
        const row = this.db.prepare(`
            SELECT COUNT(*) AS total,
                   SUM(CASE WHEN voted_at_utc IS NOT NULL THEN 1 ELSE 0 END) AS completed
            FROM assignments WHERE participant_id=?
        `).get(participantId);
        return { total: Number(row.total), completed: Number(row.completed || 0) };
    }

    getNextAssignment(participantId) {
        const assignment = this.db.prepare(`
            SELECT a.assignment_id, a.image_id, a.position, i.filename
            FROM assignments a
            JOIN participants p ON p.participant_id=a.participant_id
            JOIN images i ON i.study_id=p.study_id AND i.image_id=a.image_id
            WHERE a.participant_id=? AND a.voted_at_utc IS NULL
            ORDER BY a.position LIMIT 1
        `).get(participantId);
        if (!assignment) return null;
        return {
            assignmentId: assignment.assignment_id,
            imageId: assignment.image_id,
            position: Number(assignment.position),
            imageUrl: `/api/road-study/image/${assignment.image_id}`
        };
    }

    saveVote(participantId, { assignmentId, labelClass = null, unableReason = null }) {
        if (labelClass !== null && !ROAD_SURFACE_CLASSES.includes(labelClass)) {
            throw new Error('Invalid road-surface class');
        }
        if (unableReason !== null && !UNABLE_REASONS.includes(unableReason)) {
            throw new Error('Invalid unable-to-label reason');
        }
        if ((labelClass === null) === (unableReason === null)) {
            throw new Error('Provide exactly one label or unable-to-label reason');
        }
        const assignment = this.db.prepare(`
            SELECT voted_at_utc, label_class, unable_reason
            FROM assignments WHERE assignment_id=? AND participant_id=?
        `).get(assignmentId, participantId);
        if (!assignment) throw new Error('Unknown assignment');
        if (assignment.voted_at_utc) {
            const same = assignment.label_class === labelClass
                && assignment.unable_reason === unableReason;
            if (!same) throw new Error('Assignment was already submitted');
            return this.getProgress(participantId);
        }
        this.db.exec('BEGIN IMMEDIATE');
        try {
            this.db.prepare(`
                UPDATE assignments
                SET label_class=?, unable_reason=?, voted_at_utc=?
                WHERE assignment_id=? AND participant_id=?
            `).run(labelClass, unableReason, this.now(), assignmentId, participantId);
            const progress = this.getProgress(participantId);
            if (progress.completed === progress.total) {
                this.db.prepare(`
                    UPDATE participants SET completed_at_utc=? WHERE participant_id=?
                `).run(this.now(), participantId);
            }
            this.db.exec('COMMIT');
            return progress;
        } catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }

    addProfessionalContinuation(participantId) {
        const participant = this.db.prepare(`
            SELECT p.study_id, p.cohort, p.completed_at_utc, s.status AS study_status
            FROM participants p
            JOIN studies s ON s.study_id=p.study_id
            WHERE p.participant_id=?
        `).get(participantId);
        if (!participant || participant.cohort !== 'professional') {
            throw new Error('Professional continuation is not available for this session');
        }
        if (participant.study_status !== 'active') {
            throw new Error('This study is no longer accepting additional image sets');
        }
        if (!participant.completed_at_utc) {
            throw new Error('Finish the current assignment set before continuing');
        }
        const existing = this.db.prepare(`
            SELECT DISTINCT image_id FROM assignments WHERE participant_id=?
        `).all(participantId).map(row => row.image_id);
        let images = this.#selectImages(
            participant.study_id, 'professional', false, 18, existing
        );
        if (images.length < 18) {
            images.push(...this.#selectImages(
                participant.study_id,
                'professional',
                null,
                18 - images.length,
                [...existing, ...images]
            ));
        }
        if (images.length < 18) {
            throw new Error('No additional professional image set is available');
        }
        const current = this.getProgress(participantId);
        const insert = this.db.prepare(`
            INSERT INTO assignments(
                assignment_id, participant_id, image_id, position, is_repeat,
                repeat_of_assignment_id, assigned_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        this.db.exec('BEGIN IMMEDIATE');
        try {
            const originalIds = [];
            images.forEach((imageId, index) => {
                const assignmentId = crypto.randomUUID();
                originalIds.push(assignmentId);
                insert.run(
                    assignmentId,
                    participantId,
                    imageId,
                    current.total + index + 1,
                    0,
                    null,
                    this.now()
                );
            });
            [4, 12].forEach((sourceIndex, repeatIndex) => {
                insert.run(
                    crypto.randomUUID(),
                    participantId,
                    images[sourceIndex],
                    current.total + 19 + repeatIndex,
                    1,
                    originalIds[sourceIndex],
                    this.now()
                );
            });
            this.db.prepare(`
                UPDATE participants SET completed_at_utc=NULL WHERE participant_id=?
            `).run(participantId);
            this.db.exec('COMMIT');
        } catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
        return this.getProgress(participantId);
    }

    resolveAssignedImage(participantId, imageId) {
        const row = this.db.prepare(`
            SELECT s.study_id, i.filename
            FROM participants p
            JOIN studies s ON s.study_id=p.study_id
            JOIN assignments a ON a.participant_id=p.participant_id
            JOIN images i ON i.study_id=p.study_id AND i.image_id=a.image_id
            WHERE p.participant_id=? AND i.image_id=? AND s.status IN ('active','closed')
            LIMIT 1
        `).get(participantId, imageId);
        if (!row) return null;
        const imagePath = path.join(
            this.dataDir, 'studies', row.study_id, 'images', row.filename
        );
        return fs.existsSync(imagePath) ? imagePath : null;
    }

    exportVotes(studyId) {
        return this.db.prepare(`
            SELECT p.study_id, p.participant_id, p.cohort, p.experience, p.consent_version,
                   a.assignment_id, a.image_id, a.position, a.is_repeat,
                   a.repeat_of_assignment_id, a.label_class, a.unable_reason,
                   a.assigned_at_utc, a.voted_at_utc
            FROM participants p
            JOIN assignments a ON a.participant_id=p.participant_id
            WHERE p.study_id=? AND a.voted_at_utc IS NOT NULL
            ORDER BY p.participant_id, a.position
        `).all(studyId);
    }

    checkpoint() {
        this.db.exec('PRAGMA wal_checkpoint(FULL)');
    }
}
