// Clyfar's tree of runs (the optional `scenario_tree`, Clyfar 1.2.0), as the simple tree a
// Forecasters reader sees (JRL, 24 Dec 2026): at most four groups of runs, the background-only
// runs being one, each a large button. It opens on Clyfar's own split. A reader may split a group
// in two to look inside it, or join two back, and never has more than four on show. Choosing a
// group shows one run from it in the charts below, and lists its runs.
//
// The functions above the "drawing" line are pure and tested.
import { dayLabel } from './clyfarModel.js';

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

// ── drawing ───────────────────────────────────────────────────────────────────────────────

const element = (name, text, className) => {
    const obj = document.createElement(name);
    if (text) obj.textContent = text;
    if (className) obj.className = className;
    return obj;
};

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

/**
 * Draw the simple tree of runs into `box`. `data` is the members answer (with its `tree`), or
 * null to draw nothing; `choose` shows one run in the charts below. The page marks the run on
 * show on every `[data-run]` element here.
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
    box.append(title, lede, modes, branches, detail, runs, start);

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
