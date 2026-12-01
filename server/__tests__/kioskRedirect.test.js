import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import request from 'supertest';
import app from '../server.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('retired kiosk URLs', () => {
    test.each(['/kiosk', '/kiosk-portrait', '/portrait-kiosk'])(
        '%s redirects to the homepage',
        async (url) => {
            const response = await request(app).get(url).expect(302);
            expect(response.headers.location).toBe('/');
        }
    );

    test('the redirect target is served', async () => {
        await request(app).get('/').expect(200);
    });

    // Until 2.0.0 the target was "/?display=1", and nothing read the parameter. A display mode
    // returns with the script that draws it (#355), which will change this test.
    test('no redirect promises a display mode that no script reads', () => {
        const server = fs.readFileSync(path.join(repoRoot, 'server/server.js'), 'utf8');
        expect(server).not.toMatch(/res\.redirect\([^)]*display=/);
    });
});
