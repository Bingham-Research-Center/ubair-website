import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const source = fs.readFileSync(path.join(repoRoot, 'public/js/mobile-menu.js'), 'utf8');

function classList() {
    const names = new Set();
    return {
        add(name) { names.add(name); },
        remove(name) { names.delete(name); },
        contains(name) { return names.has(name); },
    };
}

function buildHarness(pathname = '/live_aq') {
    const listeners = {};
    const sidebarContainer = {
        classList: classList(),
        appendChild(node) { this.toggle = node; },
    };
    const document = {
        querySelector(selector) {
            if (selector === '.sidebar_container') return sidebarContainer;
            return null;
        },
        createElement() {
            return {
                className: '',
                innerHTML: '',
                classList: classList(),
                setAttribute() {},
                addEventListener(type, cb) { this[`on_${type}`] = cb; },
            };
        },
        addEventListener(type, cb) {
            listeners[type] = cb;
        },
        querySelectorAll() {
            return [];
        },
    };
    const window = {
        location: { pathname },
        innerWidth: 390,
        addEventListener() {},
    };
    const context = { window, document, console, setTimeout, clearTimeout };
    vm.createContext(context);
    vm.runInContext(source, context);
    listeners.DOMContentLoaded();
    return { listeners, sidebarContainer };
}

function touch(screenX, screenY) {
    return { changedTouches: [{ screenX, screenY }] };
}

describe('mobile menu swipe gestures', () => {
    test('opens only from intentional left-edge right swipe, then closes on left swipe', () => {
        const { listeners, sidebarContainer } = buildHarness('/live_aq');
        expect(sidebarContainer.classList.contains('active')).toBe(false);

        listeners.touchstart(touch(170, 100));
        listeners.touchend(touch(280, 100));
        expect(sidebarContainer.classList.contains('active')).toBe(false);

        listeners.touchstart(touch(18, 110));
        listeners.touchend(touch(115, 116));
        expect(sidebarContainer.classList.contains('active')).toBe(true);

        listeners.touchstart(touch(140, 120));
        listeners.touchend(touch(70, 125));
        expect(sidebarContainer.classList.contains('active')).toBe(false);
    });

    test('does not open from mostly vertical movement', () => {
        const { listeners, sidebarContainer } = buildHarness('/live_aq');
        listeners.touchstart(touch(12, 100));
        listeners.touchend(touch(96, 250));
        expect(sidebarContainer.classList.contains('active')).toBe(false);
    });

    test('does not attach swipe listeners on roads page', () => {
        const { listeners } = buildHarness('/roads');
        expect(listeners.touchstart).toBeUndefined();
        expect(listeners.touchend).toBeUndefined();
    });
});
