#!/usr/bin/env python3
"""probe.py -- check the BasinWX boxes from anywhere, with nothing but python3.

Usage:  scripts/probe.py [host ...]          default: www.basinwx.com www.basinwx.dev
Env:    DATA_UPLOAD_API_KEY   if set, also lists the last upload attempts (server >= 1.5.5)
        PROBE_TIMEOUT         seconds per request (default 15)
Exit:   0 when every check passed, 1 when something FAILed (WARN lines do not fail).

Per host it reports:
  dns      addresses; WARN if the apex domain also points somewhere that is not this box
  tls      certificate days remaining (FAIL under 14)
  health   version, manifest, commit, branch, startedAt, vendorAssets (the last four need >= 1.5.5)
  ingest   whether this process can accept an upload at all: key loaded, dirs writable (>= 1.5.5)
  vendor   HEAD of a file served out of node_modules -- tells you whether `npm install` ran
  fresh    /api/monitoring/freshness, one line per dataType and, from 1.7.9, per product
           (FAIL if observations are missing or > 60 min old)
  feed     the newest map_obs file's variables and units against DATA_MANIFEST.json in this
           checkout, if run inside the repo: WARN for a variable the manifest does not list or
           a unit it does not give (two requests, one file of about 40 kB)
  uploads  /api/monitoring/uploads, last 5 attempts and the refused ones (only with the key)
  release  the newest v* tag in this checkout, if run inside the repo, against the version served

This is the outside view only. It cannot see pm2, nginx or logs; for those you need a shell
on the box (docs/DEPLOYMENT.md section 6).
"""
import json
import os
import re
import socket
import ssl
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

DEFAULT_HOSTS = ["www.basinwx.com", "www.basinwx.dev"]
VENDOR_FILE = "/vendor/leaflet.markercluster/leaflet.markercluster.js"
TIMEOUT = float(os.environ.get("PROBE_TIMEOUT", "15"))
OBS_DEAD_MINUTES = 60
FAILED = False


def say(level, msg):
    global FAILED
    if level == "FAIL":
        FAILED = True
    print(f"  {level:<5} {msg}")


def fetch(url, method="GET", headers=None):
    """Return (status, body_text). Network errors come back as (None, message)."""
    req = urllib.request.Request(url, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:  # DNS, TLS, timeout
        return None, f"{type(e).__name__}: {e}"


def addresses(host):
    try:
        return sorted({ai[4][0] for ai in socket.getaddrinfo(host, 443, socket.AF_INET)})
    except socket.gaierror as e:
        return []


def cert_days_left(host):
    ctx = ssl.create_default_context()
    with socket.create_connection((host, 443), timeout=TIMEOUT) as sock:
        with ctx.wrap_socket(sock, server_hostname=host) as tls:
            not_after = tls.getpeercert()["notAfter"]
    expires = datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
    return (expires - datetime.now(timezone.utc)).days, expires.date().isoformat()


def newest_tag():
    try:
        out = subprocess.run(["git", "tag", "--sort=-v:refname", "--list", "v*"],
                             capture_output=True, text=True, timeout=5, check=True).stdout
        return out.split()[0] if out.split() else None
    except Exception:
        return None


def manifest_observations():
    """(version, {variable: unit}) from the DATA_MANIFEST.json beside this script's folder, or None."""
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "DATA_MANIFEST.json")
    try:
        with open(path, encoding="utf-8") as f:
            manifest = json.load(f)
        obs = manifest["dataTypes"]["observations"]
        names = obs["schema"]["items"]["properties"]["variable"]["enum"]
        units = obs.get("validation", {}).get("unitMapping", {})
        return manifest.get("version"), {name: units.get(name) for name in names}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def feed_drift(rows, declared):
    """Compare one map_obs file with the manifest's list: (sent, undeclared, wrong_units, absent).

    undeclared: variables in the file that the manifest does not list. wrong_units: (variable,
    units in the file, units declared), where the manifest gives a unit. absent: declared but
    not in this file, which one file cannot call a fault: a station sends a variable only while
    it reports it.
    """
    sent = {}
    for row in rows if isinstance(rows, list) else []:
        if isinstance(row, dict) and isinstance(row.get("variable"), str):
            sent.setdefault(row["variable"], set()).add(row.get("units"))
    undeclared = sorted(set(sent) - set(declared))
    wrong_units = sorted((name, str(unit), declared[name]) for name, units in sent.items()
                         if declared.get(name) for unit in units if unit != declared[name])
    absent = sorted(set(declared) - set(sent))
    return sent, undeclared, wrong_units, absent


def check_feed(base, served_manifest, manifest):
    version, declared = manifest
    status, body = fetch(f"{base}/api/latest/observations?prefix=map_obs_")
    name = None
    if status == 200:
        try:
            name = json.loads(body).get("filename")
        except ValueError:
            name = None
    if not name:
        say("WARN", f"feed     no newest map_obs file to read ({status})")
        return
    status, body = fetch(f"{base}/api/static/observations/{name}")
    try:
        rows = json.loads(body) if status == 200 else None
    except ValueError:
        rows = None
    if not isinstance(rows, list):
        say("WARN", f"feed     {name} could not be read ({status})")
        return
    sent, undeclared, wrong_units, absent = feed_drift(rows, declared)
    which = f"manifest {version}" + ("" if version == served_manifest else f" in this checkout (the box runs {served_manifest})")
    if undeclared:
        say("WARN", f"feed     {name} sends what {which} does not list: {', '.join(undeclared)}")
    for variable, got, want in wrong_units:
        say("WARN", f"feed     {name}: {variable} is in {got!r}, {which} says {want!r}")
    if not undeclared and not wrong_units:
        say("ok", f"feed     {name}: {len(sent)} variables, all in {which}, units as declared")
    if absent:
        say("ok", f"feed       declared, not in this file: {', '.join(absent)}")


def version_tuple(v):
    m = re.match(r"(\d+)\.(\d+)\.(\d+)", v or "")
    return tuple(int(x) for x in m.groups()) if m else None


def probe(host, tag, manifest=None):
    print(f"== {host} ==")
    base = f"https://{host}"

    ips = addresses(host)
    say("ok" if ips else "FAIL", f"dns      {' '.join(ips) or 'no A record'}")
    apex = host[4:] if host.startswith("www.") else None
    if apex:
        extra = sorted(set(addresses(apex)) - set(ips))
        if extra:
            say("WARN", f"dns      {apex} also resolves to {' '.join(extra)}, which is not this box; "
                        f"producers should target {host}")

    try:
        days, when = cert_days_left(host)
        say("FAIL" if days < 14 else "ok", f"tls      {days} days left (expires {when})")
    except Exception as e:
        say("FAIL", f"tls      {type(e).__name__}: {e}")

    status, body = fetch(f"{base}/api/health")
    if status != 200:
        say("FAIL", f"health   {status or ''} {body[:120]}")
        return
    h = json.loads(body)
    version = h.get("version")
    say("ok", f"health   version {version}  manifest {h.get('manifestVersion')}")
    if "commit" in h:
        va = h.get("vendorAssets") or {}
        say("ok", f"build    {h.get('commit')} on {h.get('branch')}, started {h.get('startedAt')}")
        if va.get("ok") is False:
            say("FAIL", f"build    vendor assets missing: {', '.join(va.get('missing', []))} -> run `npm install`, restart")
    else:
        say("WARN", "build    this server does not report commit/startedAt/vendorAssets yet (added in 1.5.5)")

    ingest = h.get("ingest")
    if ingest is None:
        say("WARN", "ingest   this server does not report ingest readiness yet (added in 1.5.5)")
    elif ingest.get("ready"):
        say("ok", "ingest   ready: upload key loaded, upload directories writable")
    else:
        say("FAIL", f"ingest   every upload will fail: {'; '.join(ingest.get('problems', []))} "
                    "-> is the right process on the port? (docs/DEPLOYMENT.md section 8)")

    vt = version_tuple(version)
    vcode, _ = fetch(base + VENDOR_FILE, method="HEAD")
    if vcode == 200:
        say("ok", "vendor   markercluster served from node_modules")
    elif vt and vt >= (1, 5, 4):
        say("FAIL", f"vendor   {VENDOR_FILE} -> {vcode}: `npm install` did not run on this box")
    else:
        say("WARN", f"vendor   {vcode} (expected: the route arrived in 1.5.4)")

    if tag and vt:
        tag_t = version_tuple(tag[1:])
        if version.endswith("-dev"):
            say("ok" if vt > tag_t else "WARN", f"release  {version} vs newest tag {tag}")
        elif vt < tag_t:
            say("WARN", f"release  serving {version}, newest tag is {tag}: deploy pending")
        else:
            say("ok", f"release  matches newest tag {tag}")

    status, body = fetch(f"{base}/api/monitoring/freshness")
    if status == 200:
        # Not late: on time, on no schedule (ad-hoc), switched off for the season (1.7.9), or
        # a product the manifest sends to the other box only (`hosts`, manifest 2.19.0).
        quiet = ("fresh", "unscheduled", "dormant", "elsewhere")

        def detail_of(f):
            age = f.get("ageMinutes")
            if age is None or f.get("status") == "elsewhere":
                return f.get("message", "")
            every = f.get("expectedFreqMinutes")
            return f"{age} min old, " + (f"expected every {every}" if every is not None else "no schedule")

        for name, f in (json.loads(body).get("freshness") or {}).items():
            st = f.get("status")
            age = f.get("ageMinutes")
            lvl = "ok" if st in quiet else "WARN"
            # Most dataTypes are seasonal or six-hourly, so stale alone only warns. Observations
            # flow every 5 minutes all year: an hour without them means ingest is down, and on
            # 2026-10-27 this script said "RESULT: ok" a full day into exactly that. No usable
            # age at all (missing, no_data, error) is no better. From manifest 2.12.0 the
            # directory also holds the airports' METAR file: the station feed is judged by its
            # own product, map_obs, so a fresh METAR file cannot hide a dead feed.
            if name == "observations":
                age = ((f.get("products") or {}).get("map_obs") or {}).get("ageMinutes", age)
            if name == "observations" and (age is None or age > OBS_DEAD_MINUTES):
                lvl = "FAIL"
            say(lvl, f"fresh    {name:<14} {st:<11} {detail_of(f)}")
            # From 1.7.9 a dataType that holds several products is judged one by one, so a dead
            # six-hourly job no longer hides behind an hourly one in the same directory.
            for pname, pf in (f.get("products") or {}).items():
                pst = pf.get("status")
                say("ok" if pst in quiet else "WARN", f"fresh      {pname:<26} {pst:<11} {detail_of(pf)}")
            if f.get("undeclared"):
                say("ok", f"fresh      not in the manifest: {', '.join(f['undeclared'])}")
    else:
        say("WARN", f"fresh    {status} {body[:100]}")

    if manifest:
        check_feed(base, h.get("manifestVersion"), manifest)

    key = os.environ.get("DATA_UPLOAD_API_KEY")
    if key:
        status, body = fetch(f"{base}/api/monitoring/uploads?limit=5", headers={"x-api-key": key})
        if status == 200 and "recent" in body:
            data = json.loads(body)

            def show(a):
                flag = "ok " if a.get("ok") else "REJ"
                print(f"           {a.get('ts')} {flag} {a.get('status')} {a.get('dataType')} "
                      f"{a.get('filename') or '-'} from {a.get('hostname') or a.get('ip')} ({a.get('detail')})")

            # Before 1.7.9 the list was emptied by a restart; now it is read back from disk.
            scope = "on record" if "rejected" in data else "since start"
            say("ok", f"uploads  {data.get('buffered', 0)} attempts {scope}; newest first:")
            for a in data.get("recent", []):
                show(a)
            # A refusal stays on record for a long time (200 are kept), so only a recent one warns.
            refused = data.get("rejected") or []
            if refused:
                try:
                    newest = datetime.fromisoformat(str(refused[0].get("ts")).replace("Z", "+00:00"))
                    hours = (datetime.now(timezone.utc) - newest).total_seconds() / 3600
                except ValueError:
                    hours = 0
                say("WARN" if hours < 24 else "ok",
                    f"uploads  {data.get('rejectedCount', len(refused))} refused attempts on record, "
                    f"the newest {hours:.0f} h ago; newest first:")
                for a in refused:
                    show(a)
        elif status == 200 and "Log file not found" in body:
            say("WARN", "uploads  this server does not list attempts yet (added in 1.5.5)")
        else:
            say("WARN", f"uploads  {status} {body[:100]}")
    else:
        say("ok", "uploads  (set DATA_UPLOAD_API_KEY to list recent attempts)")


def main(argv):
    hosts = argv[1:] or DEFAULT_HOSTS
    tag = newest_tag()
    manifest = manifest_observations()
    for host in hosts:
        probe(host, tag, manifest)
    print("RESULT:", "FAIL" if FAILED else "ok")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
