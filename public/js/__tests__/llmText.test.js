import fs from 'fs';
import { earlierClyfarText, fileState, placementText } from '../llmForecast.js';
import { jest } from '@jest/globals';
import {
    LLM_DISCLAIMER, LLM_EARLIER_LABEL, LLM_LABEL, TIER_LABELS, blockModel, describesLine, earlierBlockModel, loadLlmFiles, modelForTier, mountLlmBlocks,
} from '../llmText.js';

// Showing LLM forecast text (issue #405): when a block is drawn, when it is not, and what it
// says. The fixtures were issued at 12:10Z (Ffion) and 12:00Z (Rhiannon) on 3 Dec 2026.

const load = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/llm_forecasts/${name}`, import.meta.url), 'utf8'));
const FFION = load('llm_forecast_ffion_20261203_1210Z.json');
const RHIANNON = load('llm_forecast_rhiannon_20261203_1200Z.json');
const at = (iso) => Date.parse(iso);
const NOW = at('2026-12-03T13:00:00Z'); // 6 AM MST

describe('fileState', () => {
    test('a current file may be shown', () => {
        expect(fileState(FFION, { now: NOW })).toEqual({ show: true, reason: null });
        expect(fileState(RHIANNON, { now: NOW })).toEqual({ show: true, reason: null });
    });

    test('hidden when there is no file, or it is not an llm_forecast/1 file', () => {
        for (const odd of [null, undefined, {}, [], 'text', { ...FFION, schema: 'llm_forecast/2' }, { ...FFION, persona: 'gwen' },
            { ...FFION, issued: 'yesterday' }]) {
            expect(fileState(odd, { now: NOW })).toEqual({ show: false, reason: 'missing' });
        }
    });

    test('hidden once it is two runs old: 12 hours for Ffion, 6 for Rhiannon', () => {
        const longLived = (doc) => ({ ...doc, valid_until: '2026-12-10T00:00:00Z' });
        expect(fileState(longLived(FFION), { now: at('2026-12-04T00:09:00Z') }).show).toBe(true);
        expect(fileState(longLived(FFION), { now: at('2026-12-04T00:11:00Z') })).toEqual({ show: false, reason: 'stale' });
        expect(fileState(longLived(RHIANNON), { now: at('2026-12-03T17:59:00Z') }).show).toBe(true);
        expect(fileState(longLived(RHIANNON), { now: at('2026-12-03T18:01:00Z') })).toEqual({ show: false, reason: 'stale' });
    });

    test('hidden at its own valid_until, if that comes first', () => {
        const short = { ...FFION, valid_until: '2026-12-03T14:00:00Z' };
        expect(fileState(short, { now: at('2026-12-03T13:59:00Z') }).show).toBe(true);
        expect(fileState(short, { now: at('2026-12-03T14:00:00Z') })).toEqual({ show: false, reason: 'expired' });
    });

    test('hidden when it claims to come from the future', () => {
        expect(fileState(FFION, { now: at('2026-12-03T12:00:00Z') }).show).toBe(true);   // 10 min: clocks differ
        expect(fileState(FFION, { now: at('2026-12-03T11:00:00Z') })).toEqual({ show: false, reason: 'future' });
    });

    test('hidden when it describes an older GEFS cycle than the chart beside it', () => {
        // The text describes the 06Z cycle.
        expect(fileState(FFION, { now: NOW, chartGefs: '2026-12-03T06:00Z' }).show).toBe(true);
        expect(fileState(FFION, { now: NOW, chartGefs: '2026-12-03T00:00Z' }).show).toBe(true);
        expect(fileState(FFION, { now: NOW, chartGefs: '2026-12-03T12:00Z' })).toEqual({ show: false, reason: 'older-run' });
    });

    test('only GEFS is compared: a newer hourly HRRR run beside it hides nothing', () => {
        // Rhiannon's file names no GEFS cycle at all, so no chart can make it "older".
        expect(fileState(RHIANNON, { now: NOW, chartGefs: '2026-12-03T12:00Z' }).show).toBe(true);
        expect(fileState(FFION, { now: NOW, chartGefs: null }).show).toBe(true);
    });
});

describe('placementText', () => {
    const files = { ffion: FFION, rhiannon: RHIANNON };

    test('gives the tiers a placement has, in tab order, each from the persona that owns it', () => {
        const home = placementText('home.summary', files, { now: NOW });
        expect(home.tiers.map((t) => `${t.tier}:${t.persona}`)).toEqual(['public:ffion', 'industry:ffion', 'expert:ffion']);
        expect(home.tiers[0].text).toMatch(/^SAMPLE TEXT, NOT A FORECAST\. Cold and calm/);
        expect(home.tiers[0]).toMatchObject({ issued: '2026-12-03T12:10:00Z', describes: FFION.describes, sources: FFION.sources });

        const trends = placementText('outlook.observed_trends', files, { now: NOW });
        expect(trends.tiers.map((t) => `${t.tier}:${t.persona}`)).toEqual(['expert:rhiannon']);
    });

    test('null, so nothing is drawn, when no file has the placement', () => {
        expect(placementText('clyfar.summary', files, { now: NOW })).toBeNull();
        expect(placementText('home.summary', { ffion: null, rhiannon: RHIANNON }, { now: NOW })).toBeNull();
        expect(placementText('home.summary', {}, { now: NOW })).toBeNull();
        expect(placementText('not.a.placement', files, { now: NOW })).toBeNull();
    });

    test('ozone text follows the displayed Clyfar run when GEFS is a cycle ahead', () => {
        const clyfar = '2026-12-03T00:00Z';
        const gefs = '2026-12-03T06:00:00Z';
        const ffion = {
            ...FFION,
            describes: { ...FFION.describes, gefs, clyfar },
            placements: { ...FFION.placements, 'clyfar.summary': { public: 'Ozone could rise later this week.' } },
        };
        const current = { ffion };
        const ozone = (chartClyfar) => blockModel('clyfar.summary', current, { now: NOW, chartClyfar });

        expect(ozone('2026-12-03T00:00:00Z').tabs[0].meta).toBe('Issued 5:10 AM. Describes the Clyfar 00Z run.');
        expect(ozone(gefs)).toBeNull();
        expect(ozone('2026-12-02T18:00Z')).toBeNull();
        expect(ozone(null)).toBeNull();
        expect(blockModel('clyfar.summary', { ffion: { ...ffion, describes: { gefs } } },
            { now: NOW, chartClyfar: clyfar })).toBeNull();
        expect(blockModel('weather.discussion', current, { now: NOW, chartGefs: gefs })).not.toBeNull();
    });

    test('null when the file is stale: old text is not shown with a warning, it is not shown', () => {
        expect(placementText('home.summary', files, { now: at('2026-12-04T00:11:00Z') })).toBeNull();
    });

    test('a placement written by both keeps the tiers whose writer is current', () => {
        // Aviation: Ffion writes public and industry, Rhiannon the expert tier.
        const ffion = JSON.parse(JSON.stringify(FFION));
        ffion.placements['aviation.summary'] = { public: 'Calm at Vernal this morning.', industry: 'Calm, fog until 11 AM.' };
        const run = '2026-12-03T09:00Z';
        const rhiannon = { ...RHIANNON, describes: { ...RHIANNON.describes, hrrr: run } };
        const files = { ffion, rhiannon };
        for (const chartRunwayHrrr of [null, '2026-12-03T10:00Z']) {
            expect(placementText('aviation.summary', files, { now: NOW, chartRunwayHrrr }).tiers.map(t => t.tier))
                .toEqual(['public', 'industry']);
        }
        const both = placementText('aviation.summary', files, { now: NOW, chartRunwayHrrr: run });
        expect(both.tiers.map((t) => `${t.tier}:${t.persona}`)).toEqual(['public:ffion', 'industry:ffion', 'expert:rhiannon']);
        // Seven hours on, Rhiannon's text has gone stale and Ffion's has not.
        const later = placementText('aviation.summary', files, { now: at('2026-12-03T19:30:00Z'), chartRunwayHrrr: run });
        expect(later.tiers.map((t) => t.tier)).toEqual(['public', 'industry']);
    });

    test('text a persona does not own is ignored, even if a file carries it', () => {
        const rogue = JSON.parse(JSON.stringify(RHIANNON));
        rogue.placements['home.summary'] = { public: 'Rhiannon may not write this.' };
        expect(placementText('home.summary', { ffion: null, rhiannon: rogue }, { now: NOW })).toBeNull();
    });

    test('an overlong or empty text is left out rather than shown or cut', () => {
        const long = JSON.parse(JSON.stringify(FFION));
        long.placements['home.summary'].public = Array.from({ length: 60 }, () => 'word').join(' ');
        long.placements['home.summary'].industry = '   ';
        expect(placementText('home.summary', { ffion: long }, { now: NOW }).tiers.map((t) => t.tier)).toEqual(['expert']);
    });
});

describe('blockModel', () => {
    const files = { ffion: FFION, rhiannon: RHIANNON };

    test('is the label, the reader tabs opening on Public, and the line saying what it is', () => {
        const model = blockModel('weather.discussion', files, { now: NOW });
        expect(model.label).toBe('LLM forecast');
        expect(model.disclaimer).toBe(LLM_DISCLAIMER);
        expect(model.tabs.map((tab) => tab.label)).toEqual(['Public', 'Industry', 'Expert']);
        expect(model.tabs[0].tier).toBe('public');
        expect(LLM_DISCLAIMER).toMatch(/Generated by an LLM/);
        expect(LLM_DISCLAIMER).toMatch(/verify with official forecasts/);
        expect([LLM_LABEL, TIER_LABELS]).toEqual(['LLM forecast', { public: 'Public', industry: 'Industry', expert: 'Expert' }]);
    });

    test('never names a persona to the reader', () => {
        for (const key of ['home.summary', 'weather.discussion', 'outlook.model_guidance', 'outlook.observed_trends', 'aviation.summary']) {
            const model = blockModel(key, files, { now: NOW });
            expect(JSON.stringify(model)).not.toMatch(/ffion|rhiannon/i);
        }
    });

    test('says when it was issued, in Mountain time, and what it describes', () => {
        const model = blockModel('home.summary', files, { now: NOW });
        expect(model.tabs[0].meta).toBe('Issued 5:10 AM. Describes the GEFS 06Z run and the HRRR 09Z run, with observations to 4:50 AM.');
        const trends = blockModel('outlook.observed_trends', files, { now: NOW });
        expect(trends.tabs[0].meta).toBe('Issued 5 AM. Describes observations to 4:50 AM and aircraft data to 4:40 AM.');
    });

    test('shows "Built from" on the Expert tab only', () => {
        const model = blockModel('home.summary', files, { now: NOW });
        expect(model.tabs.map((tab) => tab.sources.length)).toEqual([0, 0, 3]);
        expect(model.tabs[2].sources[0]).toBe('GEFS 06Z percentiles (fixture)');
    });

    test('splits text into paragraphs at blank lines and joins single line breaks', () => {
        const doc = JSON.parse(JSON.stringify(FFION));
        doc.placements['home.summary'].public = 'Cold and calm.\nFog at dawn.\n\n\nSnow on the passes Saturday.';
        expect(blockModel('home.summary', { ffion: doc }, { now: NOW }).tabs[0].paragraphs)
            .toEqual(['Cold and calm. Fog at dawn.', 'Snow on the passes Saturday.']);
    });

    test('is null when there is nothing current to show', () => {
        expect(blockModel('home.summary', { ffion: null, rhiannon: null }, { now: NOW })).toBeNull();
        expect(blockModel('home.summary', files, { now: at('2026-12-05T00:00:00Z') })).toBeNull();
        expect(blockModel('home.summary', files, { now: NOW, chartGefs: '2026-12-03T12:00Z' })).toBeNull();
    });

    test('describesLine copes with a partial or empty describes block', () => {
        expect(describesLine({ gefs: '2026-12-03T06:00Z' }, NOW)).toBe('Describes the GEFS 06Z run.');
        expect(describesLine({}, NOW)).toBe('');
        expect(describesLine(undefined, NOW)).toBe('');
    });
});

describe('the renderer', () => {
    const source = fs.readFileSync(new URL('../llmText.js', import.meta.url), 'utf8');

    test('puts the text into the page as text, never as HTML', () => {
        expect(source).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML/);
    });

    test('uses tab semantics a screen reader understands', () => {
        for (const piece of ["'role', 'tablist'", "'role', 'tab'", "'role', 'tabpanel'", "'aria-selected'", "'aria-controls'"]) {
            expect(source).toContain(piece);
        }
    });

    test('opens on the first tab and keeps no memory of a reader\'s choice', () => {
        expect(source).toMatch(/select\(0\);/);
        expect(source).not.toMatch(/localStorage|sessionStorage|cookie/);
    });

    test('never asks for a file by name: before any text exists that is a 404 on every page view', () => {
        // 1.7.7 fetched latest_<persona>.json directly, and the homepage logged two 404s a visit.
        expect(source).toMatch(/fetch\('\/api\/llm-forecasts\/latest'/);
        expect(source.match(/\bfetch\(/g)).toHaveLength(1);
        expect(source).not.toMatch(/fetch\([^)]*api\/static\/llm_forecasts/);
    });
});

describe('loadLlmFiles', () => {
    const realFetch = globalThis.fetch;
    afterEach(() => { globalThis.fetch = realFetch; });
    const answer = (ok, body) => jest.fn().mockResolvedValue({ ok, json: async () => body });

    test('one request, and a null for a persona with no file', async () => {
        globalThis.fetch = answer(true, { status: 'ok', files: { ffion: FFION, rhiannon: null } });
        expect(await loadLlmFiles()).toEqual({ ffion: FFION, rhiannon: null });
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);
        expect(globalThis.fetch).toHaveBeenCalledWith('/api/llm-forecasts/latest', { cache: 'no-store' });
    });

    test('no files at all, which is today: both null, and nothing to draw', async () => {
        globalThis.fetch = answer(true, { status: 'ok', files: { ffion: null, rhiannon: null } });
        const files = await loadLlmFiles();
        expect(files).toEqual({ ffion: null, rhiannon: null });
        expect(blockModel('home.summary', files, { now: NOW })).toBeNull();
    });

    test('a failed request, a server error or an odd answer all mean "none", never an error on the page', async () => {
        for (const fetchMock of [answer(false, {}), answer(true, null), answer(true, { files: 'x' }), jest.fn().mockRejectedValue(new Error('offline'))]) {
            globalThis.fetch = fetchMock;
            expect(await loadLlmFiles()).toEqual({ ffion: null, rhiannon: null });
        }
    });

    test('a persona the site does not know is not passed on', async () => {
        globalThis.fetch = answer(true, { status: 'ok', files: { ffion: FFION, gwen: { text: 'x' } } });
        expect(Object.keys(await loadLlmFiles())).toEqual(['ffion', 'rhiannon']);
    });
});

describe('modelForTier: a page that chooses the tier itself', () => {
    const whole = blockModel('weather.discussion', { ffion: FFION, rhiannon: null }, { now: NOW });

    test('one tier of the text, so the block needs no tab row of its own', () => {
        expect(whole.tabs.map((tab) => tab.tier)).toEqual(['public', 'industry', 'expert']);
        for (const tier of ['public', 'industry', 'expert']) {
            const one = modelForTier(whole, tier);
            expect(one.tabs.map((tab) => tab.tier)).toEqual([tier]);
            expect(one.tabs[0]).toBe(whole.tabs.find((tab) => tab.tier === tier));
            expect(one.label).toBe(LLM_LABEL);
            expect(one.disclaimer).toBe(LLM_DISCLAIMER);
        }
    });

    test('what it was built from still shows for forecasters, and only for them', () => {
        expect(modelForTier(whole, 'expert').tabs[0].sources.length).toBeGreaterThan(0);
        expect(modelForTier(whole, 'public').tabs[0].sources).toEqual([]);
    });

    test('no tier named leaves the block as it is: the homepage keeps its three tabs', () => {
        expect(modelForTier(whole, undefined)).toBe(whole);
        expect(modelForTier(whole, '')).toBe(whole);
    });

    test('nothing to show stays nothing, and a tier the text lacks shows nothing', () => {
        expect(modelForTier(null, 'public')).toBeNull();
        expect(modelForTier({ ...whole, tabs: whole.tabs.filter((tab) => tab.tier !== 'industry') }, 'industry')).toBeNull();
        expect(modelForTier(whole, 'forecasters')).toBeNull();
    });

    test('the block follows the tier named on it, from the files already in hand', () => {
        const source = fs.readFileSync(new URL('../llmText.js', import.meta.url), 'utf8');
        expect(source).toMatch(/modelForTier\(whole, container\.dataset\.llmTier\)/);
        expect(source).toMatch(/attributeFilter: \['data-llm-tier'\]/);
        // A change of tier draws again; it does not ask the server again.
        expect(source).toMatch(/new MutationObserver\(draw\)/);
    });
});

describe('a block in a hidden part of the page', () => {
    const original = { document: global.document, fetch: global.fetch };
    let listeners;
    let uncovered;
    const block = () => ({
        dataset: { llmPlacement: 'aviation.summary', llmTier: 'expert' },
        parentElement: { closest: (selector) => (selector === '[hidden]' && !uncovered ? {} : null) },
        replaceChildren() {},
        hidden: true,
    });
    const openView = () => listeners.weatherview.forEach((listener) => listener());
    const settle = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };

    beforeEach(() => {
        jest.useFakeTimers();
        listeners = { weatherview: [] };
        uncovered = false;
        const blocks = [block()];
        global.document = {
            documentElement: { dataset: {} },
            querySelectorAll: () => blocks,
            addEventListener: (type, listener) => listeners[type].push(listener),
        };
        global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ files: {} }) });
    });
    afterEach(() => {
        jest.useRealTimers();
        Object.assign(global, original);
    });

    test('asks for nothing while it is hidden, at the start or on the timer', async () => {
        mountLlmBlocks();
        await settle();
        jest.advanceTimersByTime(11 * 60 * 1000);
        openView(); // a change to another view that leaves it hidden
        await settle();
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('asks once when its view is opened, then on the timer, and not again for a quick return', async () => {
        mountLlmBlocks();
        uncovered = true;
        openView();
        await settle();
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch.mock.calls[0][0]).toBe('/api/llm-forecasts/latest');
        openView();
        await settle();
        expect(global.fetch).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(5 * 60 * 1000);
        await settle();
        expect(global.fetch).toHaveBeenCalledTimes(2);
        // Back on another view: the timer asks for nothing.
        uncovered = false;
        jest.advanceTimersByTime(10 * 60 * 1000);
        await settle();
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test('a block that is on show from the start is asked for at once, as on the other pages', async () => {
        uncovered = true;
        mountLlmBlocks();
        await settle();
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });
});

// The one place old text is shown (JRL, 24 Dec 2026): on the Clyfar page, beside the earlier
// forecast it was written about, for a reader who stepped back to that forecast.
describe('text about an earlier Clyfar forecast', () => {
    const RUN = '2026-12-03T06:00Z';
    const OZONE = {
        ...FFION,
        describes: { ...FFION.describes, clyfar: RUN },
        placements: {
            ...FFION.placements,
            'clyfar.summary': { public: 'Background ozone through the week.', industry: 'Most runs stay at background.', expert: 'All clusters are background-dominant.\n\nThe share above 50 ppb is 3%, against 10% six hours earlier.' },
        },
    };
    // Two days after it was issued: long past valid_until, and past the 12 hours a current block is allowed.
    const LATER = at('2026-12-05T13:00:00Z');

    test('is shown however old it is, when it describes the very forecast on the page', () => {
        expect(fileState(OZONE, { now: LATER })).toEqual({ show: false, reason: 'expired' });
        expect(placementText('clyfar.summary', { ffion: OZONE, rhiannon: null }, { now: LATER, chartClyfar: RUN })).toBeNull();
        const text = earlierClyfarText(OZONE, { now: LATER, chartClyfar: '2026-12-03T06:00:00Z' });
        expect(text.tiers.map((entry) => entry.tier)).toEqual(['public', 'industry', 'expert']);
        expect(text.tiers[0]).toMatchObject({ text: 'Background ozone through the week.', persona: 'ffion', issued: OZONE.issued });
        expect(text.tiers[2].sources).toEqual(OZONE.sources);
    });

    test('is not shown beside any other forecast, or when the file names none', () => {
        expect(earlierClyfarText(OZONE, { now: LATER, chartClyfar: '2026-12-03T12:00:00Z' })).toBeNull();
        expect(earlierClyfarText(OZONE, { now: LATER, chartClyfar: null })).toBeNull();
        expect(earlierClyfarText(OZONE, { now: LATER })).toBeNull();
        expect(earlierClyfarText(FFION, { now: LATER, chartClyfar: RUN })).toBeNull();
    });

    test('keeps every other guard: the contract, the writer, the length, a file from the future', () => {
        const ask = (doc, now = LATER) => earlierClyfarText(doc, { now, chartClyfar: RUN });
        for (const odd of [null, undefined, [], 'text', { ...OZONE, schema: 'llm_forecast/2' }, { ...OZONE, persona: 'gwen' }, { ...OZONE, issued: 'then' }]) {
            expect(ask(odd)).toBeNull();
        }
        // Rhiannon writes none of the Clyfar page's text.
        expect(ask({ ...OZONE, persona: 'rhiannon' })).toBeNull();
        expect(ask(OZONE, at('2026-12-03T11:00:00Z'))).toBeNull();
        const long = { ...OZONE, placements: { 'clyfar.summary': { ...OZONE.placements['clyfar.summary'], public: 'word '.repeat(60) } } };
        expect(ask(long).tiers.map((entry) => entry.tier)).toEqual(['industry', 'expert']);
        const empty = { ...OZONE, placements: { 'clyfar.summary': { public: ' ' } } };
        expect(ask(empty)).toBeNull();
    });

    test('its block says it was written for the earlier forecast, when, and about which run', () => {
        const model = earlierBlockModel(OZONE, { now: LATER, chartClyfar: RUN });
        expect(model.label).toBe(LLM_EARLIER_LABEL);
        expect(LLM_EARLIER_LABEL).not.toBe(LLM_LABEL);
        expect(model.label).toMatch(/written for this earlier forecast/);
        expect(model.disclaimer).toBe(LLM_DISCLAIMER);
        expect(model.tabs.map((tab) => tab.tier)).toEqual(['public', 'industry', 'expert']);
        // Not today's text: the day it was issued is said.
        expect(model.tabs[0].meta).toBe('Issued Thu 5:10 AM. Describes the Clyfar 06Z run.');
        expect(model.tabs[2].paragraphs).toEqual(['All clusters are background-dominant.', 'The share above 50 ppb is 3%, against 10% six hours earlier.']);
        expect(model.tabs[2].sources).toEqual(OZONE.sources);
        expect(model.tabs[0].sources).toEqual([]);
        // The page shows the one tier of its view.
        expect(modelForTier(model, 'industry').tabs.map((tab) => tab.paragraphs)).toEqual([['Most runs stay at background.']]);
        expect(earlierBlockModel(OZONE, { now: LATER, chartClyfar: '2026-12-04T06:00Z' })).toBeNull();
        expect(earlierBlockModel(null, { now: LATER, chartClyfar: RUN })).toBeNull();
    });
});
