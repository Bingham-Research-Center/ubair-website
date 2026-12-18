// One of the theme's colour tokens, read from a script, and the arithmetic a drawing needs to
// put text on a colour: what a colour laid at an opacity over another looks like, and how far
// apart two colours are for a reader (WCAG 2's contrast ratio).
//
// Raw colours live only in public/css/theme/tokens.css. This module imports nothing, so a page
// that needs a token or two does not load the map's code with it. themeColours.js builds the
// data-scale ramps on it and re-exports what is here, so either module may be asked.
// tokenRgb needs a document to resolve a token against; the rest is pure.

const tokenCache = new Map();

/** A colour token ("--color-text") as [r, g, b], or null if the page does not define it. */
export function tokenRgb(token) {
    if (!tokenCache.has(token)) {
        let rgb = null;
        // An undefined token would leave a probe at its inherited colour, which is a colour but
        // not the one asked for: check that the token exists before resolving it.
        if (getComputedStyle(document.documentElement).getPropertyValue(token).trim() !== '') {
            const probe = document.createElement('span');
            probe.hidden = true;
            probe.style.color = `var(${token})`;
            document.body.appendChild(probe);
            const parts = getComputedStyle(probe).color.match(/[\d.]+/g);
            probe.remove();
            if (parts && parts.length >= 3) rgb = parts.slice(0, 3).map(Number);
        }
        tokenCache.set(token, rgb);
    }
    return tokenCache.get(token);
}

/** The CSS colour for an [r, g, b], for a style property, or '' when there is no colour. */
export const cssRgb = (rgb) => (rgb ? `rgb(${rgb.join(', ')})` : '');

/** The colour seen where `rgb` is laid at `opacity` (0 to 1) over `under`, each [r, g, b]. */
export function blendRgb(rgb, opacity, under) {
    return rgb.map((channel, i) => Math.round(opacity * channel + (1 - opacity) * under[i]));
}

// WCAG 2's relative luminance of an [r, g, b], each from 0 to 255.
function luminance(rgb) {
    const [r, g, b] = rgb.map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2's contrast ratio between two [r, g, b]: 1 for none, 21 for black on white. */
export function contrastRatio(a, b) {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
}

/** True when `light` ink reads better than `dark` on a background of colour `under`. */
export function lightInkReads(under, dark, light) {
    return contrastRatio(under, light) > contrastRatio(under, dark);
}
