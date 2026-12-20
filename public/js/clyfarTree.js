// A tree and its heatmap share a row coordinate. Branches only filter the counts.
import { svg, svgText } from './svgKit.js';
import { dayLabel } from './clyfarModel.js';

export function treeLayout(tree, mode, folded) {
    const { merges, groups, isolated } = tree[mode];
    const nodes = tree.members.map((name) => ({ leaves: [name], height: 0, example: name }));
    for (const merge of merges) {
        nodes.push({ ...merge, leaves: [...nodes[merge.left].leaves, ...nodes[merge.right].leaves] });
    }
    const root = nodes.length - 1;
    const closed = folded ?? new Set(['background', ...(groups.length ? groups : [root])]);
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
    const threshold = picker('Count daily peaks over', [50, 60, 75].map((v) => [v, 'Over ' + v + ' ppb']));
    const expand = element('button', 'Show every run', 'strip-chip');
    const reset = element('button', 'Examples', 'strip-chip');
    expand.type = reset.type = 'button';
    controls.append(method, layer, threshold, expand, reset);
    const message = element('p', '', 'chart-verdict');
    message.setAttribute('aria-live', 'polite');
    const scroll = element('div', null, 'ozone-scroll');
    scroll.tabIndex = 0;
    const facts = element('p', '', 'town-source');
    box.append(title, legend, controls, message, scroll, facts);
    let folded, selected;

    function render() {
        const mode = method.value;
        const { rows, nodes, closed, root, forks } = treeLayout(tree, mode, folded);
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
        rows.forEach(({ id, leaves, example, isolated, background, unplaced }, r) => {
            const pattern = tree.labels[example];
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
                const alpha = value === null ? 0 : Math.max(.03, Math.min(.56, ppb ? (value - 29) / 67 : value * .56));
                const text = value === null ? '—' : ppb ? String(value) : value.toFixed(2);
                g.append(svg('rect', { x: left + d * dx, y: top + r * dy, width: dx - 1, height: dy - 1,
                    class: ppb ? 'peak' : 'clyfar-cell-' + layer.value, 'fill-opacity': alpha }),
                at(text, x(d), y(r)));
            });
            const desc = example + ' · ' + tag + ' · ' + row.map((v, i) => dayLabel(dates[i]) + ' ' + (v ?? 'missing')).join(', ');
            g.append(svg('title', {}, desc));
            action(g, desc, () => { selected = leaves; choose(example); render(); });
            chart.append(g);
        });
        const n = tree[mode].groups.length;
        message.textContent = (ppb ? 'Daily peak p50 in ppb' : layer.options[layer.selectedIndex].text + ' from 0 to 1')
            + ' · ' + rows.length + ' rows for ' + members.length + ' runs · '
            + (n ? n + ' groups survived every single-run removal.' : 'No stable split beyond group 0.')
            + ' ' + tree.background.length + ' in group 0, ' + tree[mode].isolated.length + ' isolated.'
            + (selected ? ' Selected ' + selected.length + ' runs.' : '') + (compact ? ' Swipe for later dates.' : '');
        facts.textContent = 'Trial using ' + tree.compared.length + ' shared dates. Underlined dates were excluded. '
            + 'Group 0 has full background only. Quiet means no higher support on available dates. '
            + 'Brief means one or two consecutive days with higher support, sustained means at least three. '
            + '† marks a gap. A dash means no estimate. Counts always use daily peak p50.';
        const active = document.activeElement;
        const hadFocus = scroll.contains(active);
        scroll.replaceChildren(chart);
        if (hadFocus) (chart.querySelector('[aria-pressed="true"]') || scroll).focus({ preventScroll: true });
    }
    function examples() { folded = selected = undefined; render(); }
    expand.addEventListener('click', () => { folded = new Set(); selected = undefined; render(); });
    reset.addEventListener('click', examples);
    method.addEventListener('change', examples);
    layer.addEventListener('change', render);
    threshold.addEventListener('change', render);
    render();
}
