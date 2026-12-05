#!/usr/bin/env python3
"""Build public/reference/road-lines.json: the surveyed centreline of each stretch of road
UDOT reports, for the /roads map to draw in place of UDOT's own line.

UDOT sends some stretches as a handful of points (US-191 through Indian Canyon: 38 points for
67 km), so the map cut every curve. The state's roads layer (Utah Roads, UGRC, CC BY 4.0) has
the same highways by route number at a point every 100 m or so, closer through curves (every
65 m in Indian Canyon). This script clips each route between the two ends of UDOT's stretch,
thins it, checks it against UDOT's line, and writes only the stretches that pass. python3
only, no packages.

    python3 scripts/build-road-lines.py                  # stretches as basinwx.dev sends them
    python3 scripts/build-road-lines.py saved.json       # or from a saved /api/road-weather
"""
import heapq
import itertools
import json
import math
import re
import sys
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROADS_LAYER = 'https://services1.arcgis.com/99lidPhWCzftIe9K/arcgis/rest/services/UtahRoads/FeatureServer/0'
STRETCHES = 'https://www.basinwx.dev/api/road-weather'
OUT = Path(__file__).resolve().parent.parent / 'public' / 'reference' / 'road-lines.json'

TOLERANCE_M = 10       # a thinned line strays no further than this from the surveyed one
END_LIMIT_M = 300      # UDOT's stretch must start and end this close to the route
VERTEX_LIMIT_M = 300   # and every point UDOT sends must lie this close to the clipped line
JOIN_LIMIT_M = 50      # two loose ends of a route this close are taken to be joined
LENGTH_RANGE = (0.95, 1.5)   # clipped length over the length of UDOT's line

# Stretches where UDOT's own line is off the road, so the check of its points against the
# route is waived (the ends and the length are still checked). Each was looked at on the map
# on 5 Dec 2026, with UDOT's own cameras as the witness.
UDOT_LINE_IS_OFF = {
    'US-191 Vernal to Greendale Jct':
        "it follows the old road past the phosphate mine: UDOT's cameras at MP 366.12 and 367.20 "
        "are 21 m and 4 m from the route, and 928 m and 227 m from UDOT's line",
    'US-40 Through Vernal to Colorado Stateline':
        'its second point is a stray, 840 m off the highway west of Vernal',
    'US 6 Helper through Price':
        "it runs up to 570 m west of the highway through Helper: UDOT's camera at Main St, "
        "MP 232.7, is 26 m from the route and 443 m from UDOT's line",
}


def get_json(url, params=None):
    if params:
        url = f'{url}?{urllib.parse.urlencode(params)}'
    request = urllib.request.Request(url, headers={'User-Agent': 'build-road-lines'})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def route_names(stretch_name):
    """'US-6/191 Price to Green River' -> ['0006P', '0191P']: the state's name for each route."""
    match = re.match(r'\s*(?:US|SR|I)[\s-]?(\d+)(?:/(\d+))?', stretch_name, re.I)
    return [f'{int(number):04d}P' for number in match.groups() if number] if match else []


class Flat:
    """Metres east and north of a point: accurate enough across one stretch of road."""

    def __init__(self, lat, lng):
        self.lat, self.lng, self.k = lat, lng, math.cos(math.radians(lat))

    def xy(self, point):
        return ((point[1] - self.lng) * 111320 * self.k, (point[0] - self.lat) * 110540)

    def latlng(self, xy):
        return (self.lat + xy[1] / 110540, self.lng + xy[0] / (111320 * self.k))


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def nearest(point, line):
    """(distance, index of the piece of line, the point on it) nearest to point."""
    best = (float('inf'), 0, line[0])
    for i in range(len(line) - 1):
        (ax, ay), (bx, by) = line[i], line[i + 1]
        dx, dy = bx - ax, by - ay
        length2 = dx * dx + dy * dy
        t = 0 if length2 == 0 else max(0, min(1, ((point[0] - ax) * dx + (point[1] - ay) * dy) / length2))
        on = (ax + t * dx, ay + t * dy)
        d = dist(point, on)
        if d < best[0]:
            best = (d, i, on)
    return best


def length(line):
    return sum(dist(line[i], line[i + 1]) for i in range(len(line) - 1))


def fetch_route(route, box):
    """Every piece of one route inside a box, each a list of (lat, lng)."""
    pieces, offset = [], 0
    while True:
        answer = get_json(f'{ROADS_LAYER}/query', {
            'where': f"DOT_RTNAME='{route}'", 'geometry': ','.join(f'{value:.5f}' for value in box),
            'geometryType': 'esriGeometryEnvelope', 'inSR': 4326, 'spatialRel': 'esriSpatialRelIntersects',
            'outFields': 'DOT_RTNAME', 'outSR': 4326, 'geometryPrecision': 6,
            'resultOffset': offset, 'f': 'json',
        })
        if 'error' in answer:
            raise RuntimeError(answer['error'])
        for feature in answer.get('features', []):
            pieces += [[(y, x) for x, y in path] for path in feature['geometry'].get('paths', []) if len(path) > 1]
        if not answer.get('exceededTransferLimit'):
            return pieces
        offset += len(answer['features'])


def path_between(pieces, flat, start, end):
    """The way along a route's pieces from the point nearest start to the point nearest end.

    The layer cuts a route into pieces that share end points but run in either direction and
    in no order, so they are joined as a graph and the shortest way through it is taken.
    """
    lines = [[flat.xy(point) for point in piece] for piece in pieces]
    if not lines:
        return None, 'the layer has no such route here'
    ends = [((round(piece[0][0], 5), round(piece[0][1], 5)), (round(piece[-1][0], 5), round(piece[-1][1], 5))) for piece in pieces]

    def near(point):
        return min(((*nearest(point, line), n) for n, line in enumerate(lines)), key=lambda hit: hit[0])

    (start_off, si, ps, s), (end_off, ei, pe, e) = near(start), near(end)
    if max(start_off, end_off) > END_LIMIT_M:
        return None, f'an end is {max(start_off, end_off):.0f} m from the route'

    def onward(line, index, point, forward):
        """From a point on a piece to that piece's last point, or back to its first."""
        return [point] + (line[index + 1:] if forward else line[index::-1])

    if s == e:
        line = lines[s]
        return ([ps] + line[si + 1:ei + 1] + [pe] if si <= ei else [ps] + line[si:ei:-1] + [pe]), None

    roads = {}
    for n, line in enumerate(lines):
        if n in (s, e):
            continue
        a, b = ends[n]
        roads.setdefault(a, []).append((b, line))
        roads.setdefault(b, []).append((a, line[::-1]))
    # The layer has the odd break of a few tens of metres in a route: bridge those.
    used = [node for pair in ends for node in pair]
    loose = [node for node in set(used) if used.count(node) == 1]
    for i, a in enumerate(loose):
        for b in loose[i + 1:]:
            bridge = [flat.xy(a), flat.xy(b)]
            if length(bridge) <= JOIN_LIMIT_M:
                roads.setdefault(a, []).append((b, bridge))
                roads.setdefault(b, []).append((a, bridge[::-1]))
    # Arriving at either end of the last piece, the way runs on to the point nearest `end`.
    last = {ends[e][0]: onward(lines[e], ei, pe, False)[::-1], ends[e][1]: onward(lines[e], ei, pe, True)[::-1]}

    tick, heap, seen = itertools.count(), [], set()
    for forward in (True, False):
        first = onward(lines[s], si, ps, forward)
        heapq.heappush(heap, (length(first), next(tick), ends[s][1 if forward else 0], first))
    while heap:
        cost, _, node, way = heapq.heappop(heap)
        if node is None:
            return way, None
        if node in seen:
            continue
        seen.add(node)
        if node in last:
            heapq.heappush(heap, (cost + length(last[node]), next(tick), None, way + last[node][1:]))
        for onto, line in roads.get(node, []):
            if onto not in seen:
                heapq.heappush(heap, (cost + length(line), next(tick), onto, way + line[1:]))
    return None, 'the pieces of the route do not join up between the two ends'


def thin(line, tolerance):
    """Douglas-Peucker, without recursion."""
    keep = [False] * len(line)
    keep[0] = keep[-1] = True
    stack = [(0, len(line) - 1)]
    while stack:
        a, b = stack.pop()
        worst, index = 0, None
        for i in range(a + 1, b):
            d = nearest(line[i], [line[a], line[b]])[0]
            if d > worst:
                worst, index = d, i
        if index is not None and worst > tolerance:
            keep[index] = True
            stack += [(a, index), (index, b)]
    return [point for point, kept in zip(line, keep) if kept]


def encode(points):
    """Google's polyline encoding at five decimals, the form UDOT's own lines arrive in."""
    out, last = [], (0, 0)
    for lat, lng in points:
        now = (round(lat * 1e5), round(lng * 1e5))
        for value in (now[0] - last[0], now[1] - last[1]):
            value = ~(value << 1) if value < 0 else value << 1
            while value >= 0x20:
                out.append(chr((0x20 | (value & 0x1f)) + 63))
                value >>= 5
            out.append(chr(value + 63))
        last = now
    return ''.join(out)


def build(stretch):
    """The clipped, thinned centreline of one stretch, or the reason there is none."""
    udot = stretch['coordinates']
    lats, lngs = [p[0] for p in udot], [p[1] for p in udot]
    flat = Flat(sum(lats) / len(lats), sum(lngs) / len(lngs))
    box = (min(lngs) - 0.03, min(lats) - 0.03, max(lngs) + 0.03, max(lats) + 0.03)
    udot_xy = [flat.xy(point) for point in udot]
    routes = route_names(stretch['name'])
    pieces = [piece for route in routes for piece in fetch_route(route, box)]
    clipped, why = path_between(pieces, flat, udot_xy[0], udot_xy[-1])
    if clipped is None:
        return None, why
    offset = max(nearest(point, clipped)[0] for point in udot_xy)
    ratio = length(clipped) / length(udot_xy)
    if offset > VERTEX_LIMIT_M and stretch['name'] not in UDOT_LINE_IS_OFF:
        return None, f"the route strays {offset:.0f} m from UDOT's line"
    if not LENGTH_RANGE[0] <= ratio <= LENGTH_RANGE[1]:
        return None, f"the route is {ratio:.2f} times the length of UDOT's line"
    thinned = thin(clipped, TOLERANCE_M)
    return {
        'route': '/'.join(routes), 'points': [flat.latlng(xy) for xy in thinned],
        'km': length(thinned) / 1000, 'offset': offset, 'udot_km': length(udot_xy) / 1000,
    }, None


def main():
    source = sys.argv[1] if len(sys.argv) > 1 else STRETCHES
    data = get_json(source) if source.startswith('http') else json.loads(Path(source).read_text())
    stretches = [s for s in data.get('segments', []) if len(s.get('coordinates') or []) > 1]
    if not stretches:
        sys.exit(f'no stretches of road in {source}')

    lines, skipped = {}, []
    for stretch in sorted(stretches, key=lambda s: s['name']):
        name, udot = stretch['name'], stretch['coordinates']
        try:
            built, why = build(stretch)
        except Exception as error:   # one stretch failing must not lose the others
            built, why = None, f'{type(error).__name__}: {error}'
        if built is None:
            skipped.append(name)
            print(f'  skip  {name}: {why}')
            continue
        lines[name] = {
            'route': built['route'],
            'from': [round(udot[0][0], 5), round(udot[0][1], 5)],
            'to': [round(udot[-1][0], 5), round(udot[-1][1], 5)],
            'line': encode(built['points']),
        }
        print(f"  ok    {name}: {len(udot)} -> {len(built['points'])} points, "
              f"{built['udot_km']:.1f} -> {built['km']:.1f} km, UDOT's points within {built['offset']:.0f} m")
        if name in UDOT_LINE_IS_OFF:
            print(f"        UDOT's line is not checked: {UDOT_LINE_IS_OFF[name]}")

    header = {
        'source': 'Utah Roads, Utah Geospatial Resource Center (UGRC), CC BY 4.0',
        'sourceUrl': ROADS_LAYER,
        'built': date.today().isoformat(),
        'toleranceMetres': TOLERANCE_M,
    }
    body = ',\n'.join(f'    {json.dumps(name)}: {json.dumps(line, separators=(",", ":"))}' for name, line in lines.items())
    text = json.dumps(header, indent=2)[:-2] + ',\n  "lines": {\n' + body + '\n  }\n}\n'
    json.loads(text)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text)
    print(f'{len(lines)} lines written to {OUT.relative_to(OUT.parent.parent.parent)} ({len(text) / 1000:.0f} kB); '
          f'{len(skipped)} stretches keep UDOT\'s line')


if __name__ == '__main__':
    main()
