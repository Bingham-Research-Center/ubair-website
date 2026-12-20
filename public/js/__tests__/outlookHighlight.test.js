import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from '@jest/globals';
import { highlightRiskWords as highlight } from '../outlook-highlight.js';

// The risk pills and confidence words on the outlook pages and in the outlook email. Their
// colours are tokens (--risk-*, --status-*): set in outlooks.css for the pages, written inline
// by server/outlookEmailRender.js for the email. The script only names the class.

describe('highlightRiskWords', () => {
    it('gives each of the five risk words its own pill class', () => {
        const html = highlight('<p>NO RISK. LOW RISK. SOME RISK. MODERATE RISK. MEDIUM RISK. HIGH RISK.</p>');
        const classes = [...html.matchAll(/class="risk-indicator (risk-[a-z]+)">([A-Z ]+)</g)].map((m) => `${m[1]}: ${m[2]}`);
        expect(classes).toEqual([
            'risk-no: NO RISK', 'risk-low: LOW RISK', 'risk-some: SOME RISK',
            'risk-moderate: MODERATE RISK', 'risk-moderate: MODERATE RISK', 'risk-high: HIGH RISK',
        ]);
    });

    it('marks confidence with a class, not an inline colour', () => {
        const html = highlight('<p>HIGH CONFIDENCE</p><p>Medium confidence</p><p>MODERATE CONFIDENCE</p><p>LOW CONFIDENCE</p>');
        expect([...html.matchAll(/class="outlook-confidence (outlook-confidence-[a-z]+)">([A-Z ]+)</g)].map((m) => `${m[1]}: ${m[2]}`)).toEqual([
            'outlook-confidence-high: HIGH CONFIDENCE', 'outlook-confidence-medium: MEDIUM CONFIDENCE',
            'outlook-confidence-medium: MODERATE CONFIDENCE', 'outlook-confidence-low: LOW CONFIDENCE',
        ]);
        expect(html).not.toMatch(/style=/);
    });

    it('leaves ordinary text alone', () => {
        const text = '<p>Snow gauges on the Basin floor report bare ground.</p>';
        expect(highlight(text)).toBe(text);
    });
});

// The script was a classic one that set window.highlightRiskWords; it is a module now. A page
// that still loaded it with a plain <script> tag, or called it without importing it, would
// show its outlook with no pills (or not at all), so both are checked here.
describe('how the pages load it', () => {
    const root = new URL('../../../', import.meta.url);
    const read = (file) => readFileSync(new URL(file, root), 'utf8');

    it('no view loads it as a classic script, and every caller imports it', () => {
        for (const view of readdirSync(new URL('views/', root)).filter((name) => name.endsWith('.html'))) {
            const html = read(`views/${view}`);
            expect([view, /<script\s+src="[^"]*outlook-highlight\.js"/.test(html)]).toEqual([view, false]);
            if (html.includes('highlightRiskWords(')) {
                expect(html).toContain("import { highlightRiskWords } from '/public/js/outlook-highlight.js';");
            }
        }
        expect(read('public/js/forecast_outlooks.js')).toContain("import { highlightRiskWords } from './outlook-highlight.js';");
    });

    it('/forecast_outlooks renders an outlook with its pills, run here against a stand-in page', async () => {
        const element = () => ({ innerHTML: '', textContent: '', classList: { toggle() {} }, querySelectorAll: () => [] });
        const heading = element();
        const content = element();
        const archive = element();
        let ready;
        const { default: MarkdownIt } = await import('markdown-it');
        Object.assign(globalThis, {
            // The page gets markdown-it from the CDN as a global; this is the same version.
            markdownit: (options) => new MarkdownIt(options),
            document: {
                addEventListener: (name, listener) => { if (name === 'DOMContentLoaded') ready = listener; },
                getElementById: () => ({ querySelector: (selector) => (selector === 'h2' ? heading : content) }),
                querySelector: () => archive,
                querySelectorAll: () => [],
            },
            window: { location: { search: '' }, addEventListener() {} },
            history: { pushState() {} },
            fetch: async (url) => ({
                ok: true,
                status: 200,
                json: async () => [{ filename: 'outlook_20260306_1300.md' }],
                text: async () => '### Day 1–5 (Fri 6 Mar -- Tue 10 Mar):\nNO RISK OF ELEVATED OZONE\n\nHIGH CONFIDENCE\n',
                url,
            }),
        });
        try {
            await import('../forecast_outlooks.js');
            ready();
            await new Promise((resolve) => setTimeout(resolve, 50));
            expect(heading.textContent).toBe('Latest outlook');
            expect(content.innerHTML).toContain('<span class="risk-indicator risk-no">NO RISK</span> OF ELEVATED OZONE');
            expect(content.innerHTML).toContain('<span class="outlook-confidence outlook-confidence-high">HIGH CONFIDENCE</span>');
            expect(content.innerHTML).toContain('Issued 6 Mar 2026, 1:00 pm MT');
        } finally {
            for (const name of ['markdownit', 'document', 'window', 'history', 'fetch']) delete globalThis[name];
        }
    });
});
