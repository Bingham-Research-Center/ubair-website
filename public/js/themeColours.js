// Reading the theme's colour tokens from a script, for drawings that cannot be coloured by a
// stylesheet rule: the forecast map's picture, and marks whose colour is a band of a scale.
//
// Raw colours live only in public/css/theme/tokens.css. A script that needs one asks for the
// token here and gets the numbers back, so a change of theme changes the drawings too. A token
// on its own, with no ramp, is read by themeTokens.js, which imports nothing and is re-exported
// here: a page that needs only that does not load the map's code with it.
// Browser only: these need a document to resolve a token against.

import { rampColour } from './mapLayers.js';
import { tokenRgb } from './themeTokens.js';

export { cssRgb, tokenRgb } from './themeTokens.js';

const rampCache = new Map();

/**
 * A data-scale ramp's steps as [r, g, b], lightest first: --scale-<name>-1 to -5, or the
 * single --scale-freezing for the neutral band about 32 °F.
 */
export function rampSteps(name) {
    if (!rampCache.has(name)) {
        const tokens = name === 'freezing' ? ['--scale-freezing'] : [1, 2, 3, 4, 5].map((step) => `--scale-${name}-${step}`);
        rampCache.set(name, tokens.map(tokenRgb).filter(Boolean));
    }
    return rampCache.get(name);
}

/** The [r, g, b] of one band's colour (`{ ramp, t }` from mapLayers.js), or null for a clear band. */
export function bandRgb(colour) {
    return colour ? rampColour(rampSteps(colour.ramp), colour.t) : null;
}
