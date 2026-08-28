import { afterEach, describe, expect, test } from '@jest/globals';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { createRoadStudyRouter } from '../routes/roadStudy.js';
import { ROAD_SURFACE_CLASSES, RoadStudyStore } from '../roadStudyStore.js';

let cleanup = null;

function fixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'basinwx-road-routes-'));
    const bundle = path.join(root, 'bundle');
    fs.mkdirSync(path.join(bundle, 'images'), { recursive: true });
    const images = [];
    for (let index = 0; index < 25; index += 1) {
        const imageId = crypto.createHash('sha256').update(`route-${index}`)
            .digest('hex').slice(0, 24);
        const filename = `${imageId}.jpg`;
        const bytes = Buffer.from(`image-${index}`);
        fs.writeFileSync(path.join(bundle, 'images', filename), bytes);
        images.push({
            image_id: imageId,
            filename,
            owner_label: ROAD_SURFACE_CLASSES[index % 5],
            is_difficult: false,
            is_anchor: index < 20,
            camera_group: `camera-${index % 3}`,
            sha256: crypto.createHash('sha256').update(bytes).digest('hex')
        });
    }
    fs.writeFileSync(path.join(bundle, 'manifest.json'), JSON.stringify({
        schema_version: 1,
        study_id: 'route-test',
        taxonomy: {
            id: 'road_surface_v1',
            classes: ROAD_SURFACE_CLASSES.map(id => ({
                id,
                title: id,
                description: id
            }))
        },
        images
    }));
    const store = new RoadStudyStore({
        dataDir: path.join(root, 'data'),
        sessionSecret: 'route-test-secret'
    });
    store.importBundle(bundle);
    store.activateStudy('route-test');
    return { root, store };
}

afterEach(async () => {
    if (cleanup) {
        await cleanup();
        cleanup = null;
    }
});

describe('road study API', () => {
    test('creates anonymous sessions and protects assigned images and writes', async () => {
        const { root, store } = fixture();
        const app = express();
        app.use(express.json());
        app.use('/api/road-study', createRoadStudyRouter({
            store,
            professionalCode: 'professional-secret',
            consentVersion: 'approved-test-v1'
        }));
        const server = app.listen(0);
        await new Promise(resolve => server.once('listening', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        cleanup = async () => {
            await new Promise(resolve => server.close(resolve));
            store.close();
            fs.rmSync(root, { recursive: true, force: true });
        };

        const config = await fetch(`${base}/api/road-study/config`);
        expect(config.status).toBe(200);
        const configBody = await config.json();
        expect(configBody.taxonomy.classes.map(item => item.id))
            .toEqual(ROAD_SURFACE_CLASSES);
        expect(JSON.stringify(configBody)).not.toContain('owner_label');

        const deniedProfessional = await fetch(`${base}/api/road-study/session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: base },
            body: JSON.stringify({
                cohort: 'professional',
                inviteCode: 'wrong',
                experience: 'road_weather',
                consent: true
            })
        });
        expect(deniedProfessional.status).toBe(403);

        const created = await fetch(`${base}/api/road-study/session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: base },
            body: JSON.stringify({
                cohort: 'public',
                experience: 'regular_driver',
                consent: true
            })
        });
        expect(created.status).toBe(201);
        const setCookie = created.headers.get('set-cookie');
        expect(setCookie).toContain('Path=/api/road-study');
        expect(setCookie).toContain('HttpOnly');
        expect(setCookie).toContain('SameSite=Strict');
        const cookie = setCookie.split(';')[0];
        const session = await created.json();
        expect(session.progress).toEqual({ total: 20, completed: 0 });
        expect(session.continuationAvailable).toBe(false);
        expect(session.assignment).not.toHaveProperty('isRepeat');
        expect(session.assignment).not.toHaveProperty('ownerLabel');

        const image = await fetch(
            `${base}${session.assignment.imageUrl}`,
            { headers: { Cookie: cookie } }
        );
        expect(image.status).toBe(200);
        expect(image.headers.get('content-type')).toBe('image/jpeg');

        const malformedCookie = await fetch(`${base}/api/road-study/session`, {
            headers: { Cookie: 'basinwx_road_study=%E0%A4%A' }
        });
        expect(malformedCookie.status).toBe(401);

        const crossOrigin = await fetch(`${base}/api/road-study/vote`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: cookie,
                Origin: 'https://attacker.example'
            },
            body: JSON.stringify({
                assignmentId: session.assignment.assignmentId,
                labelClass: 'dry'
            })
        });
        expect(crossOrigin.status).toBe(403);

        const vote = await fetch(`${base}/api/road-study/vote`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: base },
            body: JSON.stringify({
                assignmentId: session.assignment.assignmentId,
                labelClass: 'dry'
            })
        });
        expect(vote.status).toBe(200);
        expect((await vote.json()).progress.completed).toBe(1);
    });
});
