import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    LAUNCH_BANNER_HEADLINE, LAUNCH_BANNER_DETAIL, addLaunchBanner,
} from '../launchBanner.js';

// The v2 launch sash (1 Dec 2026): top-right corner of every sidebar page, hidden on small
// screens, never in the way of a click. It is temporary; launchBanner.js says how to retire it.

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (file) => fs.readFileSync(path.join(repoRoot, file), 'utf8');

// The few DOM calls addLaunchBanner makes, so the suite needs no browser.
function fakeDocument() {
    const element = (tag) => ({
        tag, className: '', textContent: '', attributes: {}, children: [],
        setAttribute(name, value) { this.attributes[name] = value; },
        append(...nodes) { this.children.push(...nodes); },
    });
    const find = (node, cls) => (node.className === cls ? node
        : node.children.map((child) => find(child, cls)).find(Boolean) || null);
    const body = element('body');
    return { body, createElement: element, querySelector: (sel) => find(body, sel.replace(/^\./, '')) };
}

describe('launch banner', () => {
    test('says what John asked for, as text', () => {
        expect(LAUNCH_BANNER_HEADLINE).toBe('Version 2!');
        expect(LAUNCH_BANNER_DETAIL).toBe('Newly launched Dec 2026');

        const doc = fakeDocument();
        const banner = addLaunchBanner(doc);
        expect(doc.body.children).toEqual([banner]);
        expect(banner.className).toBe('launch-banner');
        const [sash] = banner.children;
        expect(sash.children.map((node) => node.textContent))
            .toEqual([LAUNCH_BANNER_HEADLINE, LAUNCH_BANNER_DETAIL]);
    });

    test('is added once however often it is asked for', () => {
        const doc = fakeDocument();
        addLaunchBanner(doc);
        expect(addLaunchBanner(doc)).toBeNull();
        expect(doc.body.children).toHaveLength(1);
    });

    test('every page with the sidebar gets it, from the sidebar loader', () => {
        const loader = read('public/js/loadSidebar.js');
        // A dynamic import: live_aq loads the loader as a classic script, where an import
        // statement is a syntax error that would take the sidebar with it.
        expect(loader).toContain("import('/public/js/launchBanner.js')");
        expect(loader).not.toMatch(/^import /m);
        expect(fs.existsSync(path.join(repoRoot, 'public/js/launchBanner.js'))).toBe(true);
        const sidebarPages = fs.readdirSync(path.join(repoRoot, 'views'))
            .filter((view) => /loadSidebar\.js/.test(read(`views/${view}`)));
        expect(sidebarPages.length).toBeGreaterThan(8);
    });

    test('the stylesheet is loaded, hides it on small screens and lets clicks through', () => {
        expect(read('public/css/main.css')).toContain("@import url('launch-banner.css');");
        const css = read('public/css/launch-banner.css');
        expect(css).toMatch(/\.launch-banner \{[^}]*pointer-events: none;/);
        expect(css).toMatch(/\.launch-banner \{[^}]*overflow: hidden;/);
        // Not across the two pages that keep a control in that corner.
        for (const page of ['live_aq', 'roads']) {
            expect(read(`views/${page}.html`)).toContain(`data-page-type="${page}"`);
            expect(css).toContain(`body[data-page-type="${page}"] .launch-banner`);
        }
        expect(css).toMatch(/@media screen and \(max-width: 1024px\) \{\s*\.launch-banner \{\s*display: none;/);
    });
});
