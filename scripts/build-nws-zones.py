#!/usr/bin/env python3
"""Build public/reference/nws-zones.json: the outline of each National Weather Service zone
and county whose alerts colour the homepage's Weather light, for the homepage map to shade
while an alert is out.

The codes are the "floor" list in server/nwsAlerts.js (BASIN_ZONES.floor); nwsZones.test.js
fails if the two lists part. The outlines come from the NWS API, which already serves them
generalised; they are thinned a little more for a map that cannot be zoomed, and rounded to
four decimal places (about 10 m). The NWS redraws zones rarely (the set in use was effective
16 Apr 2026): run this again when an alert names a code the file does not have. python3 only,
no packages.

    python3 scripts/build-nws-zones.py
"""
import json
import math
import urllib.request
from datetime import date
from pathlib import Path

API = 'https://api.weather.gov/zones'
OUT = Path(__file__).resolve().parent.parent / 'public' / 'reference' / 'nws-zones.json'
TOLERANCE_M = 150   # a thinned outline strays no further than this from the one the NWS serves

# code -> the API's zone type
ZONES = {
    'UTZ024': 'forecast',
    'UTZ114': 'forecast',
    'UTZ486': 'fire',
    'UTZ482': 'fire',
    'UTC047': 'county',
    'UTC013': 'county',
}


def fetch(code, kind):
    request = urllib.request.Request(f'{API}/{kind}/{code}', headers={
        'User-Agent': 'basinwx.com zone outlines (scripts/build-nws-zones.py)',
        'Accept': 'application/geo+json',
    })
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def off_line(point, start, end):
    """Distance in metres from `point` to the segment start-end; points are (lat, lng)."""
    scale = math.cos(math.radians(start[0]))
    x, y = (point[1] - start[1]) * scale, point[0] - start[0]
    dx, dy = (end[1] - start[1]) * scale, end[0] - start[0]
    length2 = dx * dx + dy * dy
    t = 0 if length2 == 0 else max(0, min(1, (x * dx + y * dy) / length2))
    return math.hypot(x - t * dx, y - t * dy) * math.radians(1) * 6371000


def thin(ring):
    """Douglas-Peucker on a closed ring: the first point is kept, and so is the one furthest from it."""
    far = max(range(len(ring)), key=lambda i: off_line(ring[i], ring[0], ring[0]))
    keep = {0, far, len(ring) - 1}
    spans = [(0, far), (far, len(ring) - 1)]
    while spans:
        first, last = spans.pop()
        worst, worst_distance = None, TOLERANCE_M
        for i in range(first + 1, last):
            distance = off_line(ring[i], ring[first], ring[last])
            if distance > worst_distance:
                worst, worst_distance = i, distance
        if worst is not None:
            keep.add(worst)
            spans += [(first, worst), (worst, last)]
    return [ring[i] for i in sorted(keep)]


def rings(geometry):
    """Outer rings as [[lat, lng], ...]. GeoJSON puts longitude first; the site puts latitude first."""
    if geometry['type'] == 'Polygon':
        polygons = [geometry['coordinates']]
    elif geometry['type'] == 'MultiPolygon':
        polygons = geometry['coordinates']
    else:
        raise SystemExit(f"unexpected geometry: {geometry['type']}")
    out = []
    for polygon in polygons:
        ring = thin([(lat, lng) for lng, lat in polygon[0]])
        if len(ring) < 4:
            raise SystemExit('an outline thinned away to nothing')
        out.append([[round(lat, 4), round(lng, 4)] for lat, lng in ring])
    return out


def main():
    zones = {}
    for code, kind in ZONES.items():
        feature = fetch(code, kind)
        properties = feature['properties']
        if properties['id'] != code:
            raise SystemExit(f"asked for {code}, got {properties['id']}")
        zones[code] = {
            'name': properties['name'],
            'type': kind,
            'effective': properties['effectiveDate'][:10],
            'rings': rings(feature['geometry']),
        }
        print(f"{code} {properties['name']}: {sum(len(r) for r in zones[code]['rings'])} points")
    OUT.write_text(json.dumps({
        'source': 'National Weather Service zone outlines, api.weather.gov (public domain)',
        'sourceUrl': API,
        'built': date.today().isoformat(),
        'toleranceMetres': TOLERANCE_M,
        'zones': zones,
    }, separators=(',', ':')) + '\n')
    print(f'wrote {OUT} ({OUT.stat().st_size} bytes)')


if __name__ == '__main__':
    main()
