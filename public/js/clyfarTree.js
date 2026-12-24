// Clyfar's tree of runs (the optional `scenario_tree`, Clyfar 1.2.0), drawn two ways.
//
// The simple tree (JRL, 24 Dec 2026) is what a reader sees: at most four groups of runs, the
// background-only runs being one, each a large button. It opens on Clyfar's own split. A reader
// may split a group in two to look inside it, or join two back, and never has more than four on
// show. Choosing a group shows one run from it in the charts below, and lists its runs.
//
// The full drawing, every run with its daily values against the joins, is behind a closed
// disclosure and is drawn only when that is opened. There a tree and its heatmap share a row
// coordinate, and branches only filter the counts.
//
// The functions above the "drawing" line are pure and tested.
import { svg, svgText } from './svgKit.js';
import { SHOWN_THRESHOLDS, cellOpacity, dayLabel } from './clyfarModel.js';

/**
 * The most groups on show beyond the background-only runs. With those runs that makes four
 * scenarios at most (JRL, 24 Dec 2026).
 */
export const MAX_BRANCHES = 3;

/** Every node of one tree: a leaf for each placed run, then each join, in the file's order. */
export function treeNodes(tree, mode) {
    const nodes = tree.members.map((name, id) => ({ id, leaves: [name], example: name, height: 0 }));
    for (const merge of tree[mode].merges) {
        nodes.push({ ...merge, id: nodes.length, leaves: [...nodes[merge.left].leaves, ...nodes[merge.right].leaves] });
    }
    return nodes;
}

/**
 * The tree cut into `count` branches, as ids: the joins are undone from the last, which is the
 * one whose two sides differ most. Fewer when the tree has fewer runs.
 */
export function cutInto(nodes, count) {
    let ids = nodes.length ? [nodes.length - 1] : [];
    while (ids.length < count) {
        const open = Math.max(-1, ...ids.filter((id) => nodes[id].left !== undefined));
        if (open < 0) break;
        ids = ids.flatMap((id) => (id === open ? [nodes[id].left, nodes[id].right] : [id]));
    }
    return ids;
}

/**
 * The branches the simple tree opens on: `{ ids, suggested, capped }`. They are Clyfar's own
 * split when it has one (`suggested` branches, 1 for no split), and never more than MAX_BRANCHES:
 * past that the tree is cut at the cap instead, and `capped` says so.
 */
export function startBranches(tree, mode, nodes = treeNodes(tree, mode)) {
    const branch = tree[mode];
    const cut = (branch.cuts ?? []).find((candidate) => candidate.k === branch.selectedK) ?? (branch.groups.length ? branch : null);
    const own = cut ? [...cut.groups, ...cut.isolated.map((name) => tree.members.indexOf(name))] : cutInto(nodes, 1);
    const capped = own.length > MAX_BRANCHES;
    return { ids: inTreeOrder(capped ? cutInto(nodes, MAX_BRANCHES) : own, nodes), suggested: own.length, capped };
}

/** Branches in the tree's own order, top to bottom. */
export function inTreeOrder(ids, nodes) {
    const wanted = new Set(ids);
    const ordered = [];
    const visit = (id) => {
        if (wanted.has(id)) ordered.push(id);
        else if (nodes[id]?.left !== undefined) {
            visit(nodes[id].left);
            visit(nodes[id].right);
        }
    };
    if (nodes.length) visit(nodes.length - 1);
    return ordered;
}

/** True when a branch on show can be split in two without passing the cap. */
export function canSplit(ids, id, nodes, max = MAX_BRANCHES) {
    return ids.includes(id) && nodes[id]?.left !== undefined && ids.length < max;
}

/** The branches after one is split into its two sides; the same branches when it cannot be. */
export function splitBranch(ids, id, nodes, max = MAX_BRANCHES) {
    return canSplit(ids, id, nodes, max) ? ids.flatMap((other) => (other === id ? [nodes[id].left, nodes[id].right] : [other])) : ids;
}

/** The branches after everything under a join is put back together as that one branch. */
export function joinBranches(ids, join, nodes) {
    const under = new Set();
    const collect = (id) => {
        under.add(id);
        if (nodes[id]?.left !== undefined) {
            collect(nodes[id].left);
            collect(nodes[id].right);
        }
    };
    if (nodes[join]?.left === undefined) return ids;
    collect(join);
    if (!ids.some((id) => id !== join && under.has(id))) return ids;
    return inTreeOrder([...ids.filter((id) => !under.has(id)), join], nodes);
}

/**
 * What tells one group's example run from another's, for the line under a group's name: when its
 * strongest higher level has support, and how much at most. "5 Jan to 8 Jan, peak 0.33"; '' for
 * a run with no higher support. `strengths` is that level's possibilities in the run, by date.
 */
export function exampleNote(tree, dates, example, strengths) {
    const pattern = tree.labels?.[example];
    const days = pattern?.peak ? (pattern.days?.[pattern.peak] ?? []) : [];
    if (days.length === 0) return '';
    const day = (index) => dayLabel(dates[index]).split(' ').slice(1).join(' ');
    const when = days.length === 1 ? day(days[0]) : `${day(days[0])} to ${day(days.at(-1))}`;
    const peak = Math.max(...days.map((index) => strengths?.[index]).filter(Number.isFinite));
    return Number.isFinite(peak) ? `${when}, peak ${peak === 0 ? '<0.01' : peak.toFixed(2)}` : when;
}

/** "17 runs", "1 run". */
export const runCount = (count) => `${count} run${count === 1 ? '' : 's'}`;

/** How far apart the two sides of a join are, in the tree's own measure: "0.50 in support", "12.8 ppb". */
export function separationText(height, mode) {
    return mode === 'p50' ? `${height.toFixed(1)} ppb in the day's peak` : `${height.toFixed(2)} in support`;
}

/**
 * What the page says about where the simple tree starts. Clyfar recommends a split only when it
 * holds with any one run taken away; a split the reader makes is their own look at the tree.
 */
export function startText({ suggested, capped }) {
    if (suggested <= 1) {
        return 'Clyfar finds no split of these runs that holds when any one run is taken away, so they start as one group. '
            + 'A split made here is your own look at the tree, not Clyfar\'s.';
    }
    if (capped) {
        return `Clyfar's own split has ${suggested} groups. This page shows ${MAX_BRANCHES} at most beside the background-only runs, `
            + 'so it starts from the cut that separates the runs most.';
    }
    return `Clyfar's own split: ${suggested} groups beside the background-only runs. It held when each run was taken away in turn.`;
}

export function treeLayout(tree, mode, folded, cut) {
    const { merges } = tree[mode];
    const { groups, isolated } = cut ?? tree[mode];
    const nodes = tree.members.map((name) => ({ leaves: [name], height: 0, example: name }));
    for (const merge of merges) {
        nodes.push({ ...merge, leaves: [...nodes[merge.left].leaves, ...nodes[merge.right].leaves] });
    }
    const root = nodes.length - 1;
    const closed = folded ?? new Set(['background', ...(cut || groups.length ? groups : [root])]);
    const rows = [], forks = [];
    function visit(id) {
        const node = nodes[id];
        if (node.left === undefined || closed.has(id)) {
            node.row = rows.length;
            rows.push({ ...node, id, isolated: isolated.includes(node.example) && node.leaves.length === 1 });
        } else {
            visit(node.left);
            visit(node.right);
            node.row = (nodes[node.left].row + nodes[node.right].row) / 2;
            forks.push(id);
        }
    }
    if (tree.background.length) {
        const names = tree.background;
        if (closed.has('background')) {
            rows.push({ id: 'background', leaves: names, example: names[0], background: true });
        } else {
            names.forEach((name) => rows.push({ leaves: [name], example: name, background: true }));
        }
    }
    if (root >= 0) visit(root);
    tree.unplaced.forEach((name) => rows.push({ leaves: [name], example: name, unplaced: true }));
    return { rows, forks, nodes, closed, root };
}

export function dailyCount(rows, day, threshold) {
    const values = rows.map((row) => row[day]).filter(Number.isFinite);
    return values.length ? values.filter((v) => v > threshold).length + '/' + values.length : '—';
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

const element = (name, text, className) => {
    const obj = document.createElement(name);
    if (text) obj.textContent = text;
    if (className) obj.className = className;
    return obj;
};

function action(node, label, callback) {
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', label);
    node.setAttribute('tabindex', '0');
    node.addEventListener('click', callback);
    node.addEventListener('keydown', (event) => {
        if (['Enter', ' '].includes(event.key)) {
            event.preventDefault();
            callback();
        }
    });
}

function picker(label, items) {
    const select = element('select', null, 'clyfar-select');
    select.setAttribute('aria-label', label);
    for (const [key, text] of items) select.add(new Option(text, key));
    return select;
}

const windows = (days) => [...new Set(days.map((d) => d < 5 ? 'early' : d < 10 ? 'middle' : 'late'))].join(' + ');

export function timingText(tree, dates, row, strengths) {
    const p = tree.labels[row.example];
    if (!p?.days || row.background || row.unplaced) return '';
    const category = p.peak;
    const days = category ? p.days[category] : [];
    const when = windows(days);
    const shared = (indices) => windows(indices.filter((d) => tree.compared.includes(d)));
    const matching = row.leaves.filter((m) => {
        const q = tree.labels[m];
        return q.days && (category ? shared(q.days[category]) === shared(days) : !shared(q.higher));
    }).length;
    const count = row.leaves.length;
    const agreement = count > 1 && (!category || shared(days))
        ? ' · ' + matching + ' of ' + count + (category ? ' share these time windows' : ' also quiet on shared dates') : '';
    if (!category) return 'No higher support on available dates' + agreement;
    const name = category[0].toUpperCase() + category.slice(1);
    const period = when.replace('middle', 'mid-forecast');
    const timing = when.includes('+') || p.gaps.length || dates.length <= 5 ? period : period + ' only';
    const peak = Math.max(...days.map((d) => strengths?.[d]).filter(Number.isFinite));
    const strength = Number.isFinite(peak) ? ' · peak ' + (peak === 0 ? '<0.01' : peak.toFixed(2)) : '';
    const stamps = days.map((i) => dates[i].slice(5).replace('-', '/')).join(', ');
    return name + ' support ' + timing + (p.gaps.length ? ' on available dates' : '') + ' · ' + stamps + strength + agreement;
}

/** The full drawing: every run against the joins, with its daily values. Behind the disclosure. */
function drawFullTree(box, data, choose, owner) {
    const { tree, scenarios, members, dates, possibility } = data;
    const legend = element('p', 'Each folded row shows one real example. Open + to see its runs. Select a row for details below. '
        + 'Forks joining farther left differ more. Select a fork to fold it.', 'chart-lede');
    const controls = element('div', null, 'clyfar-picker');
    const method = picker('Group runs by', [['support', 'Group by category support'], ['p50', 'Group by peak ppb']]);
    const layer = picker('Show cells for', [['p50', 'Peak ppb'], ['moderate', 'Moderate support'],
        ['elevated', 'Elevated support'], ['extreme', 'Extreme support'], ['background', 'Background support']]);
    const threshold = picker('Count daily peaks over', SHOWN_THRESHOLDS.map((v) => [v, 'Over ' + v + ' ppb']));
    const expand = element('button', 'Show every run', 'strip-chip');
    const reset = element('button', 'Examples', 'strip-chip');
    expand.type = reset.type = 'button';
    const split = picker('Number of branches beyond group 0', []);
    controls.append(method, layer, threshold, split, expand, reset);
    const message = element('p', '', 'chart-verdict');
    message.setAttribute('aria-live', 'polite');
    const scroll = element('div', null, 'ozone-scroll');
    scroll.tabIndex = 0;
    const facts = element('p', '', 'town-source');
    const timing = element('ul', null, 'ozone-timing');
    const help = element('details', null, 'ozone-key');
    help.append(element('summary', 'How to read the branches, dates and counts'), facts);
    box.replaceChildren(legend, controls, message, scroll, timing, help);
    let folded, selected;

    function render() {
        const mode = method.value;
        const branch = tree[mode];
        const cuts = branch.cuts || [];
        const manual = split.value !== 'auto';
        const cut = cuts.find((c) => c.k === (manual ? Number(split.value) : branch.selectedK));
        const { rows, nodes, closed, root, forks } = treeLayout(tree, mode, folded, cut);
        folded = closed;
        const values = layer.value === 'p50' ? scenarios.p50 : possibility[layer.value];
        const ppb = layer.value === 'p50';
        const compact = window.matchMedia('(max-width: 700px)').matches;
        const dy = 30, dx = compact ? 38 : 44, left = compact ? 144 : 304, top = selected ? 81 : 60, edge = compact ? 46 : 100;
        const y = (r) => top + (r + .5) * dy;
        const x = (d) => left + (d + .5) * dx;
        const width = left + dates.length * dx, height = top + dy * rows.length + 4;
        const chart = svg('svg', { viewBox: [0, 0, width, height].join(' '), width, height, 'aria-label': 'Forecast tree and daily values' });
        const at = (text, px, py, cls) => svgText(text, { x: px, y: py, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: cls });
        const counts = (names, py) => {
            const samples = names.map((m) => scenarios.p50[members.indexOf(m)]);
            dates.forEach((_, d) => chart.append(at(dailyCount(samples, d, Number(threshold.value)), x(d), py)));
        };
        chart.append(at('Month/day', left / 2, 13), at(compact ? 'Above / reporting' : 'All runs above / reporting', left / 2, 39));
        dates.forEach((date, i) => {
            const label = at(date.slice(5).replace('-', '/'), x(i), 13, tree.compared.includes(i) ? '' : 'unused');
            label.append(svg('title', {}, dayLabel(date)));
            chart.append(label);
        });
        counts(members, 39);
        if (selected) {
            chart.append(at('Selected runs', left / 2, 64));
            counts(selected, 64);
        }
        const scale = nodes[root]?.height || 1;
        const px = (node) => edge - node.height * (edge - 10) / scale;
        const endpoint = (id) => folded.has(id) ? edge : px(nodes[id]);
        if (cut && forks.length) {
            const xCut = px(cut);
            const first = rows.findIndex((r) => !r.background);
            const end = rows.filter((r) => !r.unplaced).length;
            chart.append(svg('line', { x1: xCut, x2: xCut, y1: top + first * dy, y2: top + end * dy,
                class: 'cut', 'stroke-dasharray': '3 3' }));
        }
        for (const id of forks) {
            const node = nodes[id], a = nodes[node.left], b = nodes[node.right];
            const label = 'Fold ' + node.leaves.length + ' runs into ' + node.example;
            const path = 'M' + endpoint(node.left) + ' ' + y(a.row) + ' H' + px(node) + ' V' + y(b.row) + ' H' + endpoint(node.right);
            const g = svg('g', { class: tree[mode].groups.includes(id) ? 'fork stable' : 'fork' },
                svg('path', { d: path, fill: 'none' }), svg('circle', { cx: px(node), cy: y(node.row), r: 4 }),
                svg('title', {}, label + ' · separation ' + node.height.toFixed(2) + (mode === 'p50' ? ' ppb' : ' support')));
            action(g, label, () => { folded.add(id); selected = node.leaves; choose(node.example); render(); });
            chart.append(g);
        }
        timing.replaceChildren();
        rows.forEach(({ id, leaves, example, isolated, background, unplaced }, r) => {
            const pattern = tree.labels[example];
            const summary = timingText(tree, dates, rows[r], possibility[pattern.peak]?.[members.indexOf(example)]);
            if (summary && (leaves.length > 1 || example === owner.dataset.selected || rows.length <= 7)) {
                const item = element('li');
                item.append(element('strong', 'Run ' + example.slice(-3) + ' · '), summary);
                timing.append(item);
            }
            const row = values[members.indexOf(example)];
            const multi = leaves.length > 1;
            const tag = background ? 'Group 0' : unplaced ? 'Unplaced' : isolated ? 'Isolated' : pattern.label;
            const g = svg('g', { 'data-run': example, 'aria-pressed': String(owner.dataset.selected === example) },
                at(example.slice(-3), compact ? 121 : 190, y(r)));
            if (!compact) g.append(at(tag + (pattern.gaps.length ? ' †' : ''), 252, y(r)));
            if (multi || (background && r === 0 && tree.background.length > 1)) {
                const toggle = svg('g', { class: 'toggle' },
                    svg('rect', { x: edge + 4, y: y(r) - 13, width: compact ? 48 : 60, height: 26, rx: 5 }),
                    at((multi ? '+ ' : '− ') + (background ? tree.background.length : leaves.length), compact ? 74 : 134, y(r)));
                action(toggle, (multi ? 'Expand ' : 'Fold ') + (background ? 'group zero' : example), () => {
                    if (multi) folded.delete(id);
                    else folded.add('background');
                    selected = background ? tree.background : leaves;
                    choose(example);
                    render();
                });
                chart.append(toggle);
            }
            row.forEach((value, d) => {
                // Support takes the page's five shades (cellOpacity, JRL 18 Dec). Peak ppb has no shade
                // of its own until JRL sets one: those cells carry their number alone.
                const alpha = ppb || value === null ? 0 : cellOpacity(value);
                const text = value === null ? '—' : ppb ? String(value) : value.toFixed(2);
                g.append(svg('rect', { x: left + d * dx, y: top + r * dy, width: dx - 1, height: dy - 1,
                    class: ppb ? 'peak' : 'clyfar-cell-' + layer.value, 'fill-opacity': alpha }),
                at(text, x(d), y(r)));
            });
            const desc = example + ' · ' + tag + ' · ' + (summary ? summary + ' · ' : '') + row.map((v, i) => dayLabel(dates[i]) + ' ' + (v ?? 'missing')).join(', ');
            g.append(svg('title', {}, desc));
            action(g, desc, () => { selected = leaves; choose(example); render(); });
            chart.append(g);
        });
        timing.hidden = !timing.childElementCount;
        const checked = cut?.agreement == null ? 'too few runs to check stability'
            : Math.round(cut.agreement * tree.members.length) + '/' + tree.members.length + ' single-run removals kept the split';
        const n = branch.groups.length;
        const splitInfo = cut ? (manual ? 'Preview' : 'Automatic') + ' · ' + cut.k + ' branches beyond group 0 · '
            + (cut.gap * 100).toFixed(1) + '% gap in tree height · ' + checked + '.'
            : (n ? n + ' groups survived every single-run removal.' : 'No recommended split beyond group 0.');
        message.textContent = (ppb ? 'Daily peak p50 in ppb' : layer.options[layer.selectedIndex].text + ' from 0 to 1')
            + ' · ' + rows.length + ' rows for ' + members.length + ' runs · '
            + splitInfo
            + ' ' + tree.background.length + ' in group 0, ' + (cut || branch).isolated.length + ' isolated.'
            + (selected ? ' Selected ' + selected.length + ' runs.' : '') + (compact ? ' Swipe for later dates.' : '');
        facts.textContent = 'Trial using ' + tree.compared.length + ' shared dates. Underlined dates were excluded. '
            + 'Group 0 has full background only. Quiet means no higher support on available dates. '
            + 'Brief means one or two consecutive days with higher support, sustained means at least three. '
            + '† marks a gap. A dash means no estimate. Counts always use daily peak p50. '
            + (timing.hidden ? '' : 'Each example lists dates of support for its strongest higher category. '
                + 'Peak is support on a 0–1 scale. It is not a probability. A match uses the same windows on shared dates, '
                + 'even if exact days differ. Early covers days 1–5, mid-forecast 6–10 and late the rest. ')
            + (cut ? 'The dashed line marks the chosen cut. A branch can be a single isolated run.' : '');
        const active = document.activeElement;
        const hadFocus = scroll.contains(active);
        scroll.replaceChildren(chart);
        if (hadFocus) (chart.querySelector('[aria-pressed="true"]') || scroll).focus({ preventScroll: true });
    }
    function examples() { folded = selected = undefined; render(); }
    expand.addEventListener('click', () => { folded = new Set(); selected = undefined; render(); });
    reset.addEventListener('click', examples);
    function loadCuts() {
        const branch = tree[method.value];
        split.replaceChildren(new Option('Automatic split', 'auto'));
        // No more than the cap: four scenarios with group 0 (JRL, 24 Dec 2026).
        for (const c of (branch.cuts || []).filter((candidate) => candidate.k <= MAX_BRANCHES)) {
            split.add(new Option('Try ' + c.k + ' branches' + (c.k === branch.selectedK ? ' (suggested)' : ''), c.k));
        }
        split.hidden = split.options.length === 1;
        split.value = 'auto';
        examples();
    }
    method.addEventListener('change', loadCuts);
    split.addEventListener('change', examples);
    layer.addEventListener('change', render);
    threshold.addEventListener('change', render);
    loadCuts();
}

/**
 * Draw the tree of runs into `box`: the simple tree, and the full drawing behind a disclosure.
 * `data` is the members answer (with its `tree`), or null to draw nothing; `choose` shows one
 * run in the charts below. The page marks the run on show on every `[data-run]` element here.
 */
export function drawTree(box, data, choose) {
    box.replaceChildren();
    box.hidden = !data?.tree;
    if (box.hidden) return;
    const { tree, members, dates, possibility } = data;
    const total = members.length;
    const button = (text, className, onClick) => {
        const node = element('button', text, className);
        node.type = 'button';
        node.addEventListener('click', onClick);
        return node;
    };

    const title = element('h3', 'Which runs go together?');
    const lede = element('p', 'Clyfar joins the runs whose days are most alike. They are shown as four groups at most, the runs that stay at '
        + 'background being one. Choose a group to see one of its runs below. Split a group in two to look inside it.', 'chart-lede');
    const modes = element('div', null, 'clyfar-picker ozone-modes');
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', 'Join runs by');
    const branches = element('ul', null, 'ozone-branches');
    const detail = element('p', '', 'chart-verdict');
    detail.setAttribute('aria-live', 'polite');
    const runs = element('div', null, 'ozone-runs');
    const start = element('p', '', 'town-source');
    const full = element('details', null, 'hazard-more chart-table ozone-full');
    const fullBox = element('div');
    full.append(element('summary', 'Every run on the tree, day by day'), fullBox);
    // The full drawing costs a few hundred SVG nodes: made when it is first asked for.
    full.addEventListener('toggle', () => {
        if (full.open && !fullBox.childElementCount) drawFullTree(fullBox, data, choose, box);
    });
    box.append(title, lede, modes, branches, detail, runs, start, full);

    let mode = 'support';
    let nodes = treeNodes(tree, mode);
    let opening = startBranches(tree, mode, nodes);
    let ids = opening.ids;
    let chosen = null;   // the group whose runs are listed: a node id, or 'background'

    /** The first words of a group's caption: "Moderate support late only". */
    const nameOf = (node) => {
        const strengths = possibility[tree.labels[node.example]?.peak]?.[members.indexOf(node.example)];
        const caption = timingText(tree, dates, { example: node.example, leaves: node.leaves }, strengths);
        const label = tree.labels[node.example]?.label ?? '';
        return { head: caption.split(' · ')[0] || (label ? label[0].toUpperCase() + label.slice(1) : ''), caption, note: exampleNote(tree, dates, node.example, strengths) };
    };

    function group(key, leaves, example, name, extra, note = '') {
        const row = element('li', null, 'ozone-branch-row');
        // The rule down its side is the colour of the level its name gives: background for the
        // background-only runs, else the higher level its example run supports most.
        const level = key === 'background' ? 'background' : tree.labels[example]?.peak;
        const select = button('', 'ozone-branch', () => {
            chosen = key;
            choose(example);
            render(key);
        });
        select.dataset.run = example;
        select.dataset.group = String(key);
        select.setAttribute('aria-pressed', String(box.dataset.selected === example));
        select.classList.toggle('is-chosen', chosen === key);
        if (level) select.classList.add(`ozone-branch-${level}`);
        select.append(
            element('span', `${runCount(leaves.length)} of ${total}`, 'ozone-branch-count'),
            element('span', name, 'ozone-branch-name'),
            element('span', `Shown by run ${example.slice(-3)}${note ? `: ${note}` : ''}`, 'ozone-branch-note'),
        );
        row.append(select, ...(extra ? [extra] : []));
        return row;
    }

    function limb(id) {
        const node = nodes[id];
        if (ids.includes(id) || node.left === undefined) {
            const split = canSplit(ids, id, nodes)
                ? button('Split in two', 'strip-chip ozone-split', () => {
                    ids = splitBranch(ids, id, nodes);
                    if (chosen === id) chosen = null;
                    render(node.left);
                })
                : null;
            if (split) split.setAttribute('aria-label', `Split this group of ${runCount(node.leaves.length)} in two`);
            const { head, note } = nameOf(node);
            return group(id, node.leaves, node.example, head, split, note);
        }
        const fork = element('li', null, 'ozone-fork');
        const head = element('div', null, 'ozone-fork-head');
        const join = button('Join back', 'strip-chip ozone-join', () => {
            ids = joinBranches(ids, id, nodes);
            if (chosen !== 'background') chosen = null;
            render(id);
        });
        join.setAttribute('aria-label', `Join these ${runCount(node.leaves.length)} back into one group`);
        head.append(element('span', `${runCount(node.leaves.length)}, in two groups that differ by ${separationText(node.height, mode)}`, 'ozone-fork-note'), join);
        const inner = element('ul', null, 'ozone-branches');
        inner.append(limb(node.left), limb(node.right));
        fork.append(head, inner);
        return fork;
    }

    function render(focus) {
        const items = [];
        if (tree.background.length) items.push(group('background', tree.background, tree.background[0], 'Background only', null));
        if (nodes.length) items.push(limb(nodes.length - 1));
        branches.replaceChildren(...items);
        for (const chip of modes.querySelectorAll('[data-mode]')) chip.setAttribute('aria-pressed', String(chip.dataset.mode === mode));

        const node = chosen === 'background' ? { leaves: tree.background, example: tree.background[0] } : nodes[chosen];
        runs.replaceChildren();
        if (node && (chosen === 'background' || ids.includes(chosen))) {
            const caption = chosen === 'background' ? 'Background is fully possible on every day and nothing higher is.' : nameOf(node).caption;
            detail.textContent = `${runCount(node.leaves.length)} of ${total}${caption ? `. ${caption}` : ''}.`;
            runs.append(element('span', 'Its runs', 'clyfar-picker-label'), ...node.leaves.map((name) => {
                const chip = button(name.slice(-3), 'strip-chip', () => choose(name));
                chip.dataset.run = name;
                chip.setAttribute('aria-label', `Run ${name}`);
                chip.setAttribute('aria-pressed', String(box.dataset.selected === name));
                return chip;
            }));
        } else {
            detail.textContent = 'Choose a group to see one of its runs below, and the runs in it.';
        }
        const full4 = ids.length >= MAX_BRANCHES && ids.some((id) => nodes[id].left !== undefined);
        start.textContent = startText(opening)
            + (tree.unplaced.length ? ` ${runCount(tree.unplaced.length)} could not be placed on the tree: too few days in common.` : '')
            + (full4 ? ' Four groups are the most shown: join two back to split another.' : '');
        if (focus !== undefined) branches.querySelector(`[data-group="${focus}"]`)?.focus({ preventScroll: true });
    }

    for (const [key, text] of [['support', 'By category support'], ['p50', 'By peak ppb']]) {
        const chip = button(text, 'strip-chip', () => {
            if (mode === key) return;
            mode = key;
            nodes = treeNodes(tree, mode);
            opening = startBranches(tree, mode, nodes);
            ids = opening.ids;
            if (chosen !== 'background') chosen = null;
            render();
        });
        chip.dataset.mode = key;
        modes.append(chip);
    }
    const again = button('Start again', 'strip-chip', () => {
        opening = startBranches(tree, mode, nodes);
        ids = opening.ids;
        chosen = null;
        render();
    });
    modes.append(again);
    render();
}
