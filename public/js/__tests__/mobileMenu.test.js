import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

// Issue 590: only the button opens the mobile menu; an open menu also closes with a
// sideways swipe to the left. The script is a plain browser script, so it runs in a
// sandbox with just the parts of the DOM it touches.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const source = fs.readFileSync(path.join(repoRoot, 'public/js/mobile-menu.js'), 'utf8');

function classList() {
    const names = new Set();
    return {
        add: (name) => names.add(name),
        remove: (name) => names.delete(name),
        contains: (name) => names.has(name),
    };
}

function element() {
    const listeners = {};
    const attributes = {};
    return {
        className: '',
        innerHTML: '',
        classList: classList(),
        setAttribute: (name, value) => { attributes[name] = value; },
        getAttribute: (name) => attributes[name],
        addEventListener: (type, cb) => { listeners[type] = cb; },
        fire: (type) => listeners[type](),
        appendChild(child) { this.child = child; },
    };
}

function load(pathname) {
    const listeners = {};
    const sidebar = element();
    const document = {
        querySelector: (selector) => (selector === '.sidebar_container' ? sidebar : null),
        querySelectorAll: () => [],
        createElement: () => element(),
        addEventListener: (type, cb, options) => { listeners[type] = { cb, options }; },
    };
    const window = { location: { pathname }, innerWidth: 390, addEventListener() {} };
    const context = { window, document, console, setTimeout, clearTimeout };
    vm.createContext(context);
    vm.runInContext(source, context);
    listeners.DOMContentLoaded.cb();
    // A page that is not scrolled sideways: screen and viewport positions agree.
    const touch = (x, y) => ({ changedTouches: [{ clientX: x, clientY: y, screenX: x, screenY: y }] });
    const swipe = (fromX, fromY, toX, toY) => {
        listeners.touchstart.cb(touch(fromX, fromY));
        listeners.touchend.cb(touch(toX, toY));
    };
    return { listeners, sidebar, toggle: sidebar.child, swipe, open: () => sidebar.classList.contains('active') };
}

describe('the mobile menu (issue 590)', () => {
    test('no swipe opens it, from the edge or across a chart', () => {
        const page = load('/forecast_weather');
        page.swipe(5, 300, 200, 300);
        page.swipe(150, 300, 350, 310);
        expect(page.open()).toBe(false);
    });

    test('the button opens and closes it, and its label says what a tap does', () => {
        const page = load('/forecast_weather');
        expect(page.toggle.getAttribute('aria-label')).toBe('Open menu');
        page.toggle.fire('click');
        expect(page.open()).toBe(true);
        expect(page.toggle.getAttribute('aria-label')).toBe('Close menu');
        page.toggle.fire('click');
        expect(page.open()).toBe(false);
    });

    test('an open menu closes with a sideways swipe left, not a scroll or a short one', () => {
        const page = load('/forecast_weather');
        page.toggle.fire('click');
        page.swipe(200, 300, 170, 300);
        page.swipe(200, 300, 120, 420);
        expect(page.open()).toBe(true);
        page.swipe(200, 300, 120, 310);
        expect(page.open()).toBe(false);
    });

    test('the touch listeners are passive and are not added on /roads', () => {
        expect(load('/aviation').listeners.touchstart.options).toEqual({ passive: true });
        const roads = load('/roads');
        expect(roads.listeners.touchstart).toBeUndefined();
        expect(roads.listeners.touchend).toBeUndefined();
        expect(roads.toggle.getAttribute('aria-label')).toBe('Open menu');
    });
});
