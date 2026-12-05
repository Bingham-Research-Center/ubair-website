import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));
const { fetchJson, fetchBytes, withoutQuery } = await import('../outboundFetch.js');

const PLAIN = 'https://www.udottraffic.utah.gov/api/v2/get/cameras';
const KEYED = `${PLAIN}?key=SECRET123&format=json`;

// node-fetch rejects with an AbortError when the signal it was given fires.
const untilAborted = (signal) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' })));
});

beforeEach(() => fetch.mockReset());

describe('requests to outside services', () => {
    it('returns the parsed body and passes the headers on', async () => {
        fetch.mockResolvedValue({ ok: true, json: async () => [{ Id: 1 }] });
        expect(await fetchJson(KEYED, { headers: { Accept: 'application/json' } })).toEqual([{ Id: 1 }]);
        expect(fetch).toHaveBeenCalledWith(KEYED, expect.objectContaining({ headers: { Accept: 'application/json' } }));
    });

    it('returns bytes with their content type', async () => {
        fetch.mockResolvedValue({ ok: true, buffer: async () => Buffer.from([1, 2]), headers: { get: () => 'image/png' } });
        expect(await fetchBytes(PLAIN)).toEqual({ buffer: Buffer.from([1, 2]), contentType: 'image/png' });
    });

    it('gives up on a connection that never answers', async () => {
        fetch.mockImplementation((url, { signal }) => untilAborted(signal));
        await expect(fetchJson(KEYED, {}, 50)).rejects.toThrow(`No answer from ${PLAIN} within 0.05 s`);
    });

    it('gives up on a body that never arrives', async () => {
        fetch.mockImplementation(async (url, { signal }) => ({ ok: true, json: () => untilAborted(signal) }));
        await expect(fetchJson(KEYED, {}, 50)).rejects.toThrow(`No answer from ${PLAIN} within 0.05 s`);
    });

    it.each([
        ['a network failure', () => { throw Object.assign(new Error(`request to ${KEYED} failed, reason: getaddrinfo ENOTFOUND www.udottraffic.utah.gov`), { code: 'ENOTFOUND' }); }],
        ['a broken body', async () => ({ ok: true, json: async () => { throw new Error(`Invalid response body while trying to fetch ${KEYED}: Premature close`); } })],
        ['an answer that is not 2xx', async () => ({ ok: false, status: 503 })],
    ])('names the endpoint but never the key after %s', async (_, answer) => {
        fetch.mockImplementation(answer);
        const error = await fetchJson(KEYED).catch((thrown) => thrown);
        expect(error.message).toContain(PLAIN);
        // The log prints the whole error: message, stack, properties and any cause.
        expect(inspect(error, { depth: 5 })).not.toContain('SECRET123');
    });

    it('keeps the reason and the code of a network failure', async () => {
        fetch.mockRejectedValue(Object.assign(new Error(`request to ${KEYED} failed, reason: getaddrinfo ENOTFOUND host`), { code: 'ENOTFOUND' }));
        await expect(fetchJson(KEYED)).rejects.toMatchObject({ code: 'ENOTFOUND', message: `request to ${PLAIN} failed, reason: getaddrinfo ENOTFOUND host` });
    });

    it('says which status a refused request got', async () => {
        fetch.mockResolvedValue({ ok: false, status: 429 });
        await expect(fetchJson(KEYED)).rejects.toThrow(`${PLAIN} answered 429`);
    });

    it('cuts the query from every URL in a text and leaves the rest alone', () => {
        expect(withoutQuery(`a ${KEYED} b http://x.test/p?q=1#frag c`)).toBe(`a ${PLAIN} b http://x.test/p c`);
        expect(withoutQuery('UDOT answered 503')).toBe('UDOT answered 503');
    });

    // A bare node-fetch call has no time limit and names the key in its errors.
    it.each(['roadWeatherService', 'trafficEventsService', 'snowDetectionService'])('%s makes no request of its own', (name) => {
        const source = readFileSync(new URL(`../${name}.js`, import.meta.url), 'utf8');
        expect(source).not.toMatch(/from 'node-fetch'/);
        expect(source).not.toMatch(/\bfetch\(/);
    });
});
