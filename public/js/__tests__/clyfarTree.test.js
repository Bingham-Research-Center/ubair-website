import fs from 'fs';
import {
    MAX_BRANCHES, canSplit, cutInto, dailyCount, exampleNote, inTreeOrder, joinBranches, runCount, separationText, splitBranch, startBranches, startText,
    timingText, treeLayout, treeNodes,
} from '../clyfarTree.js';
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

// The simple tree (JRL, 24 Dec 2026): four groups at most on show, the background-only runs
// being one, so three branches beyond them. Six placed runs, joined 0+1, 2+3, then (2+3)+4, then
// (0+1)+((2+3)+4), then 5 last of all.
describe('the simple tree', () => {
    const placed = ['clyfar001', 'clyfar002', 'clyfar003', 'clyfar004', 'clyfar005', 'clyfar006'];
    const merges = [
        { left: 0, right: 1, height: 0.1, example: placed[0] },   // 6
        { left: 2, right: 3, height: 0.2, example: placed[3] },   // 7
        { left: 7, right: 4, height: 0.3, example: placed[3] },   // 8
        { left: 6, right: 8, height: 0.5, example: placed[2] },   // 9
        { left: 9, right: 5, height: 0.9, example: placed[2] },   // 10
    ];
    const tree = (branch = {}) => ({
        members: placed, background: ['clyfar000'], unplaced: [],
        support: { merges, groups: [], isolated: [], cuts: [], selectedK: 1, ...branch },
        p50: { merges: merges.map((merge) => ({ ...merge, height: merge.height * 20 })), groups: [], isolated: [], cuts: [], selectedK: 1 },
    });
    const nodes = treeNodes(tree(), 'support');

    test('four scenarios at most, the background-only runs being one', () => {
        expect(MAX_BRANCHES).toBe(3);
    });

    test('a node for each placed run, then one for each join, with the runs under it', () => {
        expect(nodes).toHaveLength(11);
        expect(nodes[0]).toEqual({ id: 0, leaves: ['clyfar001'], example: 'clyfar001', height: 0 });
        expect(nodes[8]).toMatchObject({ id: 8, left: 7, right: 4, height: 0.3, example: 'clyfar004', leaves: ['clyfar003', 'clyfar004', 'clyfar005'] });
        expect(nodes[10].leaves).toEqual(placed);
        expect(treeNodes(tree(), 'p50')[10].height).toBe(18);
    });

    test('a cut undoes the joins from the last, whose sides differ most', () => {
        expect(cutInto(nodes, 1)).toEqual([10]);
        expect(cutInto(nodes, 2)).toEqual([9, 5]);
        expect(cutInto(nodes, 3)).toEqual([6, 8, 5]);
        expect(cutInto(nodes, 6).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
        // No more branches than runs, and none for no runs.
        expect(cutInto(nodes, 99)).toHaveLength(6);
        expect(cutInto([], 3)).toEqual([]);
    });

    test('it opens on Clyfar\'s own split: one group when Clyfar recommends none', () => {
        expect(startBranches(tree(), 'support')).toEqual({ ids: [10], suggested: 1, capped: false });
        expect(startText({ suggested: 1, capped: false })).toMatch(/^Clyfar finds no split of these runs that holds when any one run is taken away/);
        expect(startText({ suggested: 1, capped: false })).toMatch(/your own look at the tree, not Clyfar's\.$/);
        // Runs Clyfar calls isolated, with no group named, are not a split.
        expect(startBranches(tree({ isolated: placed.slice(0, 4) }), 'support').ids).toEqual([10]);
    });

    test('Clyfar\'s recommended cut is used as sent, a lone run being a branch of it', () => {
        const cuts = [
            { k: 2, groups: [9], isolated: ['clyfar006'], eligible: true },
            { k: 3, groups: [6, 8], isolated: ['clyfar006'], eligible: false },
        ];
        expect(startBranches(tree({ cuts, selectedK: 2, groups: [9], isolated: ['clyfar006'] }), 'support')).toEqual({ ids: [9, 5], suggested: 2, capped: false });
        expect(startText({ suggested: 2, capped: false })).toBe('Clyfar\'s own split: 2 groups beside the background-only runs. It held when each run was taken away in turn.');
        // An older file names its groups without a list of cuts.
        expect(startBranches(tree({ cuts: undefined, selectedK: undefined, groups: [6, 8], isolated: ['clyfar006'] }), 'support')).toEqual({ ids: [6, 8, 5], suggested: 3, capped: false });
    });

    test('a split of more than three is shown at three, and the page says so', () => {
        const cuts = [{ k: 4, groups: [6, 7], isolated: ['clyfar005', 'clyfar006'], eligible: true }];
        const start = startBranches(tree({ cuts, selectedK: 4, groups: [6, 7], isolated: ['clyfar005', 'clyfar006'] }), 'support');
        expect(start).toEqual({ ids: [6, 8, 5], suggested: 4, capped: true });
        expect(startText(start)).toBe('Clyfar\'s own split has 4 groups. This page shows 3 at most beside the background-only runs, so it starts from the cut that separates the runs most.');
    });

    test('a reader splits a group in two, and never past the cap', () => {
        expect(canSplit([10], 10, nodes)).toBe(true);
        expect(splitBranch([10], 10, nodes)).toEqual([9, 5]);
        expect(splitBranch([9, 5], 9, nodes)).toEqual([6, 8, 5]);
        // Three branches on show: nothing more splits, whichever is asked.
        for (const id of [6, 8, 5]) {
            expect(canSplit([6, 8, 5], id, nodes)).toBe(false);
            expect(splitBranch([6, 8, 5], id, nodes)).toEqual([6, 8, 5]);
        }
        // A single run has nothing to split into; a branch not on show is not split.
        expect(canSplit([9, 5], 5, nodes)).toBe(false);
        expect(canSplit([9, 5], 8, nodes)).toBe(false);
        expect(splitBranch([9, 5], 5, nodes)).toEqual([9, 5]);
    });

    test('joining back puts everything under a join into one group again', () => {
        expect(joinBranches([6, 8, 5], 9, nodes)).toEqual([9, 5]);
        expect(joinBranches([6, 8, 5], 10, nodes)).toEqual([10]);
        expect(joinBranches([9, 5], 10, nodes)).toEqual([10]);
        // Nothing to join: a single run, a branch already whole, a join elsewhere in the tree.
        expect(joinBranches([9, 5], 5, nodes)).toEqual([9, 5]);
        expect(joinBranches([9, 5], 9, nodes)).toEqual([9, 5]);
        expect(joinBranches([9, 5], 7, nodes)).toEqual([9, 5]);
    });

    test('branches are listed in the tree\'s own order, and every run stays in exactly one', () => {
        expect(inTreeOrder([5, 8, 6], nodes)).toEqual([6, 8, 5]);
        expect(inTreeOrder([], nodes)).toEqual([]);
        for (const ids of [[10], [9, 5], [6, 8, 5], splitBranch(splitBranch([10], 10, nodes), 9, nodes)]) {
            expect(ids.flatMap((id) => nodes[id].leaves).sort()).toEqual([...placed].sort());
        }
    });

    test('the words on a group and on a join', () => {
        expect(runCount(1)).toBe('1 run');
        expect(runCount(17)).toBe('17 runs');
        expect(separationText(0.4987, 'support')).toBe('0.50 in support');
        expect(separationText(12.838, 'p50')).toBe('12.8 ppb in the day\'s peak');
    });

    test('a group\'s example run is told from another\'s by when its strongest level has support, and how much', () => {
        const axis = Array.from({ length: 17 }, (_, i) => new Date(Date.UTC(2026, 11, 23 + i)).toISOString().slice(0, 10));
        const labels = {
            a: { peak: 'moderate', days: { moderate: [13, 14, 15, 16], elevated: [15], extreme: [] } },
            b: { peak: 'elevated', days: { moderate: [10, 11], elevated: [11], extreme: [] } },
            c: { peak: null, days: { moderate: [], elevated: [], extreme: [] } },
            d: { label: 'brief' },
        };
        const strengths = axis.map((_, i) => (i === 14 ? 0.333 : i === 11 ? 0 : 0.1));
        expect(exampleNote({ labels }, axis, 'a', strengths)).toBe('5 Jan to 8 Jan, peak 0.33');
        expect(exampleNote({ labels }, axis, 'b', strengths)).toBe('3 Jan, peak <0.01');
        // With no strengths in hand the dates still stand; a run with no higher support has no note.
        expect(exampleNote({ labels }, axis, 'a', undefined)).toBe('5 Jan to 8 Jan');
        expect(exampleNote({ labels }, axis, 'c', strengths)).toBe('');
        expect(exampleNote({ labels }, axis, 'd', strengths)).toBe('');
        expect(exampleNote({ labels }, axis, 'nobody', strengths)).toBe('');
    });

    test('the full drawing is in the Experimental tab alone, of the newest forecast, and picks no run in that tab\'s charts', () => {
        const read = (file) => fs.readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8');
        const page = read('views/forecast_air_quality.html');
        const script = read('public/js/forecast_air_quality.js');
        expect(page).toMatch(/id="clyfar-full-tree"[^>]*data-views="experimental" hidden>/);
        // Forecasters keeps the simple tree, in "Run by run".
        expect(page).toMatch(/<div class="ozone-tree" id="clyfar-tree" hidden><\/div>/);
        // Asked for only in that tab, when reached; the newest forecast, never the archived pair or an earlier run.
        expect(script).toMatch(/async function loadFullTree\(\) \{\n    if \(!fullTreeWanted \|\| !experimental\(\)\) return;\n    const result = await ask\('\/api\/clyfar-forecast\/members'\);/);
        expect(script).toMatch(/whenNear\(byId\('clyfar-full-tree'\)/);
        expect(script.match(/drawFullTree\(/g)).toHaveLength(1);
        // A run picked there is marked there only: the tab's charts are another forecast's.
        expect(script).toContain('drawFullTree(box, result, (member) => { box.dataset.selected = member; });');
    });

    test('the simple tree draws no full drawing: that is the Experimental tab\'s, and builds no markup from text', () => {
        const script = fs.readFileSync(new URL('../clyfarTree.js', import.meta.url), 'utf8');
        const simple = script.slice(script.indexOf('export function drawTree('));
        expect(simple).not.toMatch(/drawFullTree|<details|'details'/);
        expect(script).toMatch(/export function drawFullTree\(box, data, choose, owner = box\)/);
        expect(script).not.toMatch(/innerHTML|insertAdjacentHTML|\.style\./);
        // The full drawing's own split picker stops at the cap too.
        expect(script).toMatch(/candidate\.k <= MAX_BRANCHES/);
    });
});
