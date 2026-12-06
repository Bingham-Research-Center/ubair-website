// The theme's tokens, read from public/css/theme/tokens.css and resolved to their values.
//
// Raw colours live only in tokens.css (docs/STYLE-TOKEN-GUIDE.md). A stylesheet reaches them
// through var(--…) and a browser script through public/js/themeColours.js; this is the same
// thing for code that runs with no page at all, such as the outlook email, where a client
// needs the colour itself written into the message. Nothing here holds a colour: change
// tokens.css and whatever is built from it follows.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TOKENS_CSS = path.join(here, '../public/css/theme/tokens.css');

const HEX_COLOUR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function block(css, selector) {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no ${selector} block in tokens.css`);
    const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
    return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

/** A token's value in `tokens`, following var(--other) until it reaches a literal. */
export function resolveToken(tokens, name, depth = 0) {
    const value = tokens[name];
    if (value === undefined) throw new Error(`token ${name} is not defined`);
    if (depth > 10) throw new Error(`token ${name} refers to itself`);
    const ref = value.match(/^var\((--[\w-]+)\)$/);
    return ref ? resolveToken(tokens, ref[1], depth + 1) : value;
}

/**
 * Read a tokens file.
 *
 * @returns {{
 *   css: string,                      the file with comments removed
 *   light: Record<string, string>,    the :root tokens, unresolved
 *   dark: Record<string, string>,     the same with html[data-mode="dark"] laid over them
 *   value: (name: string) => string,  a light token's resolved value
 *   colour: (name: string) => string  the same, and an error unless it is a hex colour
 * }}
 */
export function loadThemeTokens(file = TOKENS_CSS) {
    const css = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const light = block(css, ':root');
    const dark = { ...light, ...block(css, 'html[data-mode="dark"]') };
    const value = (name) => resolveToken(light, name);
    // An email cannot fall back to a stylesheet. A token that is missing, or is not a plain
    // colour, stops the caller rather than sending a message with a hole in it.
    const colour = (name) => {
        const resolved = value(name);
        if (!HEX_COLOUR_RE.test(resolved)) throw new Error(`token ${name} is not a hex colour (${resolved})`);
        return resolved;
    };
    return { css, light, dark, value, colour };
}
