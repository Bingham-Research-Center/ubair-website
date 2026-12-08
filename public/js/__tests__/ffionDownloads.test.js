import { jest } from '@jest/globals';
import { loadLatestFfionOutlook } from '../forecast_air_quality.js';

test('brief and daily discussion select their newest dated PDF independently', async () => {
    const elements = new Map();
    const get = (id) => {
        if (!elements.has(id)) elements.set(id, { hidden: true });
        return elements.get(id);
    };
    const original = { document: global.document, fetch: global.fetch };
    try {
        global.document = { getElementById: get };
        const files = ['LLM-OUTLOOK-20261207_1800Z.pdf', 'other.pdf', 'LLM-DISCUSSION-20261207_1200Z.md'];
        global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => files });
        await loadLatestFfionOutlook();
        expect(get('ffion-discussion-btn').hidden).toBe(true);
        files.push('LLM-DISCUSSION-20261207_1200Z.pdf');
        await loadLatestFfionOutlook();
        expect(get('ffion-outlook-btn').href).toMatch(/LLM-OUTLOOK-20261207_1800Z.pdf$/);
        expect(get('ffion-discussion-btn').href).toMatch(/LLM-DISCUSSION-20261207_1200Z.pdf$/);
        expect(get('ffion-discussion-btn').hidden).toBe(false);
    } finally {
        Object.assign(global, original);
    }
});
