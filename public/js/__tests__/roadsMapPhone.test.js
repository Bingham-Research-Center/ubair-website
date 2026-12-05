import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { describe, expect, it } from '@jest/globals';

// #71: on a phone the map controls and the Basin summary once covered about 70% of the map.
describe('roads map on a phone', () => {
    const css = postcss.parse(readFileSync(new URL('../../css/roads-map.css', import.meta.url), 'utf8'));
    const phone = (selector) => {
        const decls = {};
        css.walkAtRules('media', (media) => {
            if (!media.params.includes('max-width: 768px')) return;
            media.walkRules((rule) => {
                if (rule.selectors.includes(selector)) rule.walkDecls((d) => { decls[d.prop] = d.value; });
            });
        });
        return decls;
    };

    it('puts the controls and the summary above and below the map, not on it', () => {
        expect(phone('.roads-map-control-cluster')).toMatchObject({ position: 'relative', inset: 'auto' });
        expect(phone('body[data-page-type="roads"] .conditions-overlay').position).toBe('static');
    });

    it('keeps the map shorter than the screen', () => {
        expect(phone('body[data-page-type="roads"] .road-network-map').height).toMatch(/^[1-6]\dsvh$/);
    });
});
