import { afterEach, describe, expect, jest, test } from '@jest/globals';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
    ROAD_SURFACE_CLASSES,
    RoadStudyStore
} from '../roadStudyStore.js';

const temporaryDirectories = [];

function temporaryDirectory() {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'basinwx-road-study-'));
    temporaryDirectories.push(directory);
    return directory;
}

function makeBundle(root, imageCount = 25, studyId = 'round-1') {
    const bundle = path.join(root, `bundle-${studyId}`);
    const imagesDirectory = path.join(bundle, 'images');
    fs.mkdirSync(imagesDirectory, { recursive: true });
    const images = [];
    for (let index = 0; index < imageCount; index += 1) {
        const imageId = crypto.createHash('sha256').update(`image-${index}`)
            .digest('hex').slice(0, 24);
        const filename = `${imageId}.jpg`;
        const content = Buffer.from(`jpeg-fixture-${index}`);
        fs.writeFileSync(path.join(imagesDirectory, filename), content);
        images.push({
            image_id: imageId,
            filename,
            owner_label: ROAD_SURFACE_CLASSES[index % ROAD_SURFACE_CLASSES.length],
            is_difficult: index % 2 === 0,
            is_anchor: index < 20,
            camera_group: `camera-${index % 4}`,
            sha256: crypto.createHash('sha256').update(content).digest('hex')
        });
    }
    const manifest = {
        schema_version: 1,
        study_id: studyId,
        taxonomy: {
            id: 'road_surface_v1',
            classes: ROAD_SURFACE_CLASSES.map(id => ({
                id,
                title: id,
                description: `${id} description`
            }))
        },
        images
    };
    fs.writeFileSync(
        path.join(bundle, 'manifest.json'),
        JSON.stringify(manifest)
    );
    return bundle;
}

function createStore(root) {
    return new RoadStudyStore({
        dataDir: path.join(root, 'data'),
        sessionSecret: 'test-session-secret',
        now: jest.fn(() => '2026-01-01T00:00:00.000Z')
    });
}

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

describe('RoadStudyStore', () => {
    test('imports, activates, and exposes only public study metadata', () => {
        const root = temporaryDirectory();
        const store = createStore(root);
        try {
            expect(store.importBundle(makeBundle(root))).toEqual({
                studyId: 'round-1',
                images: 25,
                anchors: 20
            });
            expect(fs.statSync(store.databasePath).mode & 0o777).toBe(0o600);
            expect(store.getActiveStudy()).toBeNull();
            store.activateStudy('round-1');
            expect(store.getActiveStudy()).toMatchObject({
                studyId: 'round-1',
                imageCount: 25,
                anchorCount: 20
            });
            expect(store.getActiveStudy()).not.toHaveProperty('owner_label');
            store.closeStudy('round-1');
            expect(store.getActiveStudy()).toBeNull();
            expect(store.getStudy('round-1').status).toBe('closed');
        } finally {
            store.close();
        }
    });

    test('assigns 18 unique public images and two blind repeats', () => {
        const root = temporaryDirectory();
        const store = createStore(root);
        try {
            store.importBundle(makeBundle(root));
            store.activateStudy('round-1');
            const created = store.createSession({
                cohort: 'public',
                experience: 'regular_driver',
                consentVersion: 'test-v1'
            });
            const session = store.getSession(created.token);
            expect(session.cohort).toBe('public');
            expect(store.getProgress(session.participantId)).toEqual({
                total: 20,
                completed: 0
            });
            const assignments = store.db.prepare(`
                SELECT image_id, is_repeat FROM assignments
                WHERE participant_id=? ORDER BY position
            `).all(session.participantId);
            expect(new Set(assignments.map(row => row.image_id)).size).toBe(18);
            expect(assignments.filter(row => row.is_repeat === 1)).toHaveLength(2);
        } finally {
            store.close();
        }
    });

    test('balances assignments within the active study only', () => {
        const root = temporaryDirectory();
        const store = createStore(root);
        try {
            store.importBundle(makeBundle(root, 25, 'round-1'));
            store.activateStudy('round-1');
            store.createSession({
                cohort: 'public',
                experience: 'regular_driver',
                consentVersion: 'test-v1'
            });

            store.importBundle(makeBundle(root, 25, 'round-2'));
            store.activateStudy('round-2');
            const created = store.createSession({
                cohort: 'public',
                experience: 'regular_driver',
                consentVersion: 'test-v1'
            });
            const firstImageId = crypto.createHash('sha256').update('image-0')
                .digest('hex').slice(0, 24);
            expect(store.getNextAssignment(created.participantId).imageId)
                .toBe(firstImageId);
        } finally {
            store.close();
        }
    });

    test('gives professionals the shared anchors and records idempotent votes', () => {
        const root = temporaryDirectory();
        const store = createStore(root);
        try {
            store.importBundle(makeBundle(root));
            store.activateStudy('round-1');
            const created = store.createSession({
                cohort: 'professional',
                experience: 'road_weather',
                consentVersion: 'test-v1'
            });
            const session = store.getSession(created.token);
            const assignments = store.db.prepare(`
                SELECT a.assignment_id, a.image_id, a.is_repeat, i.is_anchor
                FROM assignments a
                JOIN participants p ON p.participant_id=a.participant_id
                JOIN images i ON i.study_id=p.study_id AND i.image_id=a.image_id
                WHERE a.participant_id=? ORDER BY a.position
            `).all(session.participantId);
            expect(assignments).toHaveLength(20);
            expect(assignments.every(row => row.is_anchor === 1)).toBe(true);
            expect(assignments.every(row => row.is_repeat === 0)).toBe(true);

            for (const assignment of assignments) {
                store.saveVote(session.participantId, {
                    assignmentId: assignment.assignment_id,
                    labelClass: 'dry'
                });
            }
            expect(store.getProgress(session.participantId)).toEqual({
                total: 20,
                completed: 20
            });
            expect(store.getSession(created.token).completed).toBe(true);
            expect(store.exportVotes('round-1')).toHaveLength(20);
            expect(() => store.saveVote(session.participantId, {
                assignmentId: assignments[0].assignment_id,
                labelClass: 'wet'
            })).toThrow('already submitted');
            expect(store.saveVote(session.participantId, {
                assignmentId: assignments[0].assignment_id,
                labelClass: 'dry'
            })).toEqual({ total: 20, completed: 20 });
        } finally {
            store.close();
        }
    });

    test('only resolves images assigned to the participant', () => {
        const root = temporaryDirectory();
        const store = createStore(root);
        try {
            store.importBundle(makeBundle(root));
            store.activateStudy('round-1');
            const first = store.createSession({
                cohort: 'public',
                experience: 'regular_driver',
                consentVersion: 'test-v1'
            });
            const session = store.getSession(first.token);
            const assignment = store.getNextAssignment(session.participantId);
            expect(store.resolveAssignedImage(
                session.participantId,
                assignment.imageId
            )).toMatch(/\.jpg$/);
            expect(store.resolveAssignedImage(
                session.participantId,
                'ffffffffffffffffffffffff'
            )).toBeNull();
        } finally {
            store.close();
        }
    });

    test('lets professionals opt into a broader set with blind repeats', () => {
        const root = temporaryDirectory();
        const store = createStore(root);
        try {
            store.importBundle(makeBundle(root, 60));
            store.activateStudy('round-1');
            const created = store.createSession({
                cohort: 'professional',
                experience: 'road_weather',
                consentVersion: 'test-v1'
            });
            const session = store.getSession(created.token);
            const initial = store.db.prepare(`
                SELECT assignment_id FROM assignments
                WHERE participant_id=? ORDER BY position
            `).all(session.participantId);
            for (const assignment of initial) {
                store.saveVote(session.participantId, {
                    assignmentId: assignment.assignment_id,
                    labelClass: 'dry'
                });
            }
            expect(store.addProfessionalContinuation(session.participantId))
                .toEqual({ total: 40, completed: 20 });
            const continued = store.db.prepare(`
                SELECT image_id, is_repeat FROM assignments
                WHERE participant_id=? ORDER BY position
            `).all(session.participantId);
            expect(new Set(continued.map(row => row.image_id)).size).toBe(38);
            expect(continued.filter(row => row.is_repeat === 1)).toHaveLength(2);
            expect(store.getSession(created.token).completed).toBe(false);
        } finally {
            store.close();
        }
    });

    test('does not assign professional continuation work after closure', () => {
        const root = temporaryDirectory();
        const store = createStore(root);
        try {
            store.importBundle(makeBundle(root, 60));
            store.activateStudy('round-1');
            const created = store.createSession({
                cohort: 'professional',
                experience: 'road_weather',
                consentVersion: 'test-v1'
            });
            const assignments = store.db.prepare(`
                SELECT assignment_id FROM assignments
                WHERE participant_id=? ORDER BY position
            `).all(created.participantId);
            for (const assignment of assignments) {
                store.saveVote(created.participantId, {
                    assignmentId: assignment.assignment_id,
                    labelClass: 'dry'
                });
            }
            store.closeStudy('round-1');
            expect(() => store.addProfessionalContinuation(created.participantId))
                .toThrow('no longer accepting');
        } finally {
            store.close();
        }
    });
});
