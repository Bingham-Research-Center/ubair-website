import fs from 'fs';
import { DEFAULT_VIEW, VIEWS, VIEW_LABELS, VIEW_TIER, searchWith, sectionVisible, viewFromSearch } from '../weatherViews.js';
import { TIER_LABELS } from '../llmText.js';

// The three views of the weather page. The choice lives in the address and nowhere else.

describe('the views', () => {
    test('are Public, Industry and Forecasters, opening on Public', () => {
        expect(VIEWS).toEqual(['public', 'industry', 'forecasters']);
        expect(DEFAULT_VIEW).toBe('public');
        expect(VIEWS.map((view) => VIEW_LABELS[view])).toEqual(['Public', 'Industry', 'Forecasters']);
    });

    test('each reads one tier of LLM text, and every tier is one llmText.js knows', () => {
        expect(VIEW_TIER).toEqual({ public: 'public', industry: 'industry', forecasters: 'expert' });
        for (const view of VIEWS) expect(Object.keys(TIER_LABELS)).toContain(VIEW_TIER[view]);
    });
});

describe('viewFromSearch', () => {
    test('the view the address names, or Public', () => {
        expect(viewFromSearch('')).toBe('public');
        expect(viewFromSearch('?view=industry')).toBe('industry');
        expect(viewFromSearch('?place=roosevelt&view=forecasters')).toBe('forecasters');
    });

    test('a view that does not exist is Public, never an empty page', () => {
        expect(viewFromSearch('?view=expert')).toBe('public');
        expect(viewFromSearch('?view=')).toBe('public');
    });

    test('a wall screen opens where the map is, unless it names a view', () => {
        expect(viewFromSearch('?kiosk=1')).toBe('industry');
        expect(viewFromSearch('?kiosk=1&view=forecasters')).toBe('forecasters');
        expect(viewFromSearch('?kiosk=1&view=public')).toBe('public');
        expect(viewFromSearch('?kiosk=0')).toBe('public');
    });
});

describe('searchWith', () => {
    test('names a view, and leaves the default out so the plain address stays plain', () => {
        expect(searchWith('', { view: 'industry' })).toBe('?view=industry');
        expect(searchWith('?view=industry', { view: 'public' })).toBe('');
        expect(searchWith('?view=industry', { view: 'forecasters' })).toBe('?view=forecasters');
    });

    test('names a place, or takes it out', () => {
        expect(searchWith('', { place: 'roosevelt' })).toBe('?place=roosevelt');
        expect(searchWith('?place=roosevelt', { place: null })).toBe('');
    });

    test('keeps every other parameter, and changes only what it is given', () => {
        expect(searchWith('?view=industry&place=myton', { place: 'jensen' })).toBe('?view=industry&place=jensen');
        expect(searchWith('?view=industry&place=myton', { view: 'public' })).toBe('?place=myton');
        expect(searchWith('?kiosk=1', { place: 'duchesne' })).toBe('?kiosk=1&place=duchesne');
    });

    test('on a wall screen the default is Industry, so Public has to be said', () => {
        expect(searchWith('?kiosk=1', { view: 'industry' })).toBe('?kiosk=1');
        expect(searchWith('?kiosk=1', { view: 'public' })).toBe('?kiosk=1&view=public');
        expect(viewFromSearch(searchWith('?kiosk=1', { view: 'public' }))).toBe('public');
    });

    test('whatever it writes, viewFromSearch reads back', () => {
        for (const view of VIEWS) expect(viewFromSearch(searchWith('?place=vernal', { view }))).toBe(view);
    });
});

describe('sectionVisible', () => {
    test('a section shows on the views its data-views lists, and on no other', () => {
        expect(sectionVisible('public industry', 'public')).toBe(true);
        expect(sectionVisible('public industry', 'forecasters')).toBe(false);
        expect(sectionVisible('industry  forecasters', 'forecasters')).toBe(true);
        expect(sectionVisible('', 'public')).toBe(false);
        expect(sectionVisible(undefined, 'public')).toBe(false);
    });
});

describe('the module', () => {
    const source = fs.readFileSync(new URL('../weatherViews.js', import.meta.url), 'utf8');

    test('keeps the choice in the address only: nothing is remembered on the device', () => {
        expect(source).toMatch(/history\.replaceState/);
        expect(source).not.toMatch(/localStorage|sessionStorage|cookie/);
        // replaceState, not pushState: changing view is not a step the back button undoes.
        expect(source).not.toMatch(/pushState/);
    });

    test('asks the server for nothing', () => {
        expect(source).not.toMatch(/\bfetch\(/);
    });
});
