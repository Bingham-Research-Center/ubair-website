// A tree and its heatmap share a row coordinate. Branches only filter the counts.
import { svg, svgText } from './svgKit.js';
import { SHOWN_THRESHOLDS, cellOpacity, dayLabel } from './clyfarModel.js';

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

export function drawTree(box, data, choose) {
    box.replaceChildren();
    box.hidden = !data?.tree;
    if (box.hidden) return;
    const { tree, scenarios, members, dates, possibility } = data;
    const title = element('h3', 'Which runs rise together?');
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
    box.append(title, legend, controls, message, scroll, timing, help);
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
            if (summary && (leaves.length > 1 || example === box.dataset.selected || rows.length <= 7)) {
                const item = element('li');
                item.append(element('strong', 'Run ' + example.slice(-3) + ' · '), summary);
                timing.append(item);
            }
            const row = values[members.indexOf(example)];
            const multi = leaves.length > 1;
            const tag = background ? 'Group 0' : unplaced ? 'Unplaced' : isolated ? 'Isolated' : pattern.label;
            const g = svg('g', { 'data-run': example, 'aria-pressed': String(box.dataset.selected === example) },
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
        for (const c of branch.cuts || []) {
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
