import { dailyCount, timingText, treeLayout } from '../clyfarTree.js';
import { readTree } from '../../../server/clyfarForecast.js';

const dates = ['2026-12-18', '2026-12-19'];
const members = ['clyfar000', 'clyfar001', 'clyfar002', 'clyfar003', 'clyfar004'];
const bundle = { dates, members, scenarios: { p50: [[35, 35], [55, 55], [52, 56], [60, 65], [61, 65]] } };
const branch = {
    merges: [
        { left: 0, right: 1, height: 0.1, example: members[1] },
        { left: 2, right: 3, height: 0.2, example: members[3] },
        { left: 4, right: 5, height: 0.7, example: members[2] },
    ],
    stable_groups: [4, 5], isolated: [],
};
const raw = {
    method: 'dated_trajectories_v1', dates, reporting: [5, 5], compared: [0, 1],
    members: members.slice(1), background: [members[0]], unplaced: [],
    patterns: Object.fromEntries(members.map((m) => [m, { label: 'brief', gaps: [], higher_days: [0] }])),
    support: branch, p50: { ...branch, stable_groups: [] },
};

test('examples, expansion and alternative grouping preserve membership', () => {
    const tree = readTree(raw, bundle);
    const folded = treeLayout(tree, 'support');
    expect(folded.rows.map((row) => row.example)).toEqual([members[0], members[1], members[3]]);
    expect(folded.forks).toEqual([6]);
    expect(treeLayout(tree, 'p50').rows).toHaveLength(2);
    expect(treeLayout(tree, 'support', new Set()).rows.map((r) => r.example)).toEqual(members);
    expect(dailyCount([[50], [51], [null]], 0, 50)).toEqual('1/2');
    expect(dailyCount([[null]], 0, 50)).toEqual('—');
});

test('a stale or malformed tree cannot assign runs or repeat a branch', () => {
    for (const change of [{ dates: [...dates].reverse() }, { members }, { reporting: [3, 4] },
        { patterns: null }, { support: { ...branch, merges: [branch.merges[0], ...branch.merges.slice(0, 2)] } },
        { p50: { ...branch, stable_groups: [4, 6] } }]) {
        expect(readTree({ ...raw, ...change }, bundle)).toBeNull();
    }
});

test('a quiet run needs no joins', () => {
    const empty = { merges: [], stable_groups: [], isolated: [] };
    const tree = readTree({ ...raw, background: members, members: [], compared: [], support: empty, p50: empty }, bundle);
    expect(treeLayout(tree, 'support').rows).toHaveLength(1);
    expect(treeLayout(tree, 'support', new Set()).rows).toHaveLength(5);
});

test('inspect a three-way cut with isolated runs without replacing the recommendation', () => {
    const cuts = [
        { k: 2, nodes: [4, 5], height: .45, gap_fraction: .714, deletion_agreement: 1, eligible: true },
        { k: 3, nodes: [2, 3, 4], height: .15, gap_fraction: .143, deletion_agreement: .75, eligible: false },
    ];
    const support = { ...branch, cuts, selected_k: 2 };
    const tree = readTree({ ...raw, support }, bundle);
    expect(treeLayout(tree, 'support').rows).toHaveLength(3);
    const preview = treeLayout(tree, 'support', undefined, tree.support.cuts[1]);
    expect(preview.rows).toHaveLength(4);
    expect(preview.rows.filter((r) => r.isolated).map((r) => r.example)).toEqual(members.slice(3));
    for (const bad of [{ selected_k: 3 }, { cuts: [{ ...cuts[0], nodes: [4, 6] }] },
        { cuts: [{ ...cuts[0], height: .8 }] }]) {
        expect(readTree({ ...raw, support: { ...support, ...bad } }, bundle)).toBeNull();
    }
});

test('moderate early and moderate late use different dates and matching counts', () => {
    const axis = Array.from({ length: 15 }, (_, i) => '2026-12-' + (10 + i));
    const pattern = (d) => ({ days: { moderate: [d] }, peak: 'moderate', higher: [d], gaps: [] });
    const tree = { compared: axis.map((_, i) => i), labels: { a: pattern(1), b: pattern(2), c: pattern(12) } };
    const leaves = ['a', 'b', 'c'];
    expect(timingText(tree, axis, { example: 'a', leaves })).toBe('Moderate support early only · 12/11 · 2 of 3 share these time windows');
    expect(timingText(tree, axis, { example: 'c', leaves })).toBe('Moderate support late only · 12/22 · 1 of 3 share these time windows');
    expect(timingText(tree, axis, { example: 'a', leaves }, [0, .12])).toContain('peak 0.12');
    expect(timingText(tree, axis, { example: 'a', leaves }, [0, 0])).toContain('peak <0.01');
    tree.labels.c.gaps = [0];
    expect(timingText(tree, axis, { example: 'c', leaves })).not.toContain('only');
});
