import { jest } from '@jest/globals';
import { loadFfionLink } from '../forecast_air_quality.js';

// The page asks the server for one name per link (GET /api/latest), never for the folder.
describe("Ffion's two PDF links", () => {
    const original = { document: global.document, fetch: global.fetch };
    let elements;
    const get = (id) => {
        if (!elements.has(id)) elements.set(id, { hidden: true });
        return elements.get(id);
    };
    const answers = (filename, ok = true) => {
        global.fetch = jest.fn().mockResolvedValue({ ok, json: async () => ({ filename }) });
    };

    beforeEach(() => {
        elements = new Map();
        global.document = { getElementById: get };
    });
    afterEach(() => Object.assign(global, original));

    test('on basinwx.dev the outlook link is the newest outlook PDF the server names', async () => {
        answers('LLM-OUTLOOK-20261207_1800Z.pdf');
        await loadFfionLink('outlook', 'www.basinwx.dev');
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch.mock.calls[0][0]).toBe('/api/latest/llm_outlooks?prefix=LLM-OUTLOOK-&ext=.pdf');
        expect(get('ffion-outlook-btn').href).toBe('/api/static/llm_outlooks/LLM-OUTLOOK-20261207_1800Z.pdf');
        expect(get('ffion-outlook-date').textContent).toMatch(/Dec/);
        expect(get('ffion-outlook-btn').hidden).toBe(false);
    });

    // John, 24 Dec 2026: the outlook PDF is linked on basinwx.dev alone.
    test.each(['www.basinwx.com', 'basinwx.com', 'theme.basinwx.dev', 'localhost', undefined])(
        'on %s the outlook is never asked for and its link stays hidden', async (host) => {
            answers('LLM-OUTLOOK-20261207_1800Z.pdf');
            await loadFfionLink('outlook', host);
            expect(global.fetch).not.toHaveBeenCalled();
            expect(elements.has('ffion-outlook-btn')).toBe(false);
        });

    test('the discussion link is on every host', async () => {
        answers('LLM-DISCUSSION-20261207_1200Z.pdf');
        await loadFfionLink('discussion', 'www.basinwx.com');
        expect(get('ffion-discussion-btn').hidden).toBe(false);
    });

    test('the discussion link is asked for on its own and never moves the outlook link', async () => {
        answers('LLM-DISCUSSION-20261207_1200Z.pdf');
        await loadFfionLink('discussion');
        expect(global.fetch.mock.calls[0][0]).toBe('/api/latest/llm_outlooks?prefix=LLM-DISCUSSION-&ext=.pdf');
        expect(get('ffion-discussion-btn').href).toBe('/api/static/llm_outlooks/LLM-DISCUSSION-20261207_1200Z.pdf');
        expect(get('ffion-discussion-btn').hidden).toBe(false);
        expect(elements.has('ffion-outlook-btn')).toBe(false);
    });

    test.each([
        ['no file yet', null],
        ['a discussion for another hour', 'LLM-DISCUSSION-20261207_1800Z.pdf'],
        ['a name with a path in it', '../LLM-DISCUSSION-20261207_1200Z.pdf'],
        ['the outlook under the discussion link', 'LLM-OUTLOOK-20261207_1200Z.pdf'],
    ])('the discussion link stays hidden for %s', async (_, filename) => {
        answers(filename);
        await loadFfionLink('discussion');
        expect(elements.has('ffion-discussion-btn')).toBe(false);
    });

    test('a failed answer leaves the link hidden', async () => {
        answers('LLM-OUTLOOK-20261207_1800Z.pdf', false);
        await loadFfionLink('outlook', 'www.basinwx.dev');
        expect(global.fetch).toHaveBeenCalledTimes(1);
        global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
        await loadFfionLink('outlook', 'www.basinwx.dev');
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(elements.has('ffion-outlook-btn')).toBe(false);
    });
});
