# Deployment runbook — ubair-website

Canonical runbook for bringing up, operating, and troubleshooting `ubair-website` on the two Linode boxes. Same procedure works on both; the only difference is which branch and which domain.

## 1. Topology

### 1a. As deployed today (verified 2026-08-13)

| Role | Branch | Domain | pm2 app name | Port | Repo path | Runs as |
|---|---|---|---|---|---|---|
| Production | `ops` | `www.basinwx.com` | **`ubair-site`** | `3000` | **`/var/www/ubair-website`** | **`root`** |
| Rehearsal mirror | `dev` | `www.basinwx.dev` | `basinwx-dev` | `3001` | `/srv/ubair-website` | `deploy` |

Both rows confirmed by direct inspection on 2026-08-13 (`pm2 describe`, `ss -ltnp`, `git
rev-parse`, matching on-disk data-file counts). Production was inspected first; the dev box was
inspected later the same day, retiring the temporary `WEBSITE-DEVBOX-HANDOFF-aug13.md` (deleted
in the same change — its findings are folded into §1a, §7, §8, §10 and §11a here).

**The two boxes are not laid out the same way.** Production is the divergent one: dev already
matches the target layout in §1b, production does not. Don't generalise a fact from one box to
the other — every difference below was a real surprise.

Divergences from the target layout (§1b), on production:

- pm2 app is named **`ubair-site`**, not `basinwx-ops`. Since 2026-10-27 it is started from
  `ecosystem.config.cjs` with `PM2_APP_NAME=ubair-site` (§1c's first step), so it has the
  config's restart backoff, `NODE_ENV=production`, memory ceiling and timestamped logs; before
  that it was hand-started with none of them. Renaming it is still a deliberate migration, not
  a side effect of a deploy — see §1c.
- **pm2 is the only thing that may start the app.** A pre-pm2 systemd unit,
  `ubair-website.service` (`User=www-data`, no `EnvironmentFile`), stayed enabled until
  2026-10-27 and took port 3000 after a reboot (§8). It has been removed; `pm2-root.service`
  is the only unit that should launch `server/server.js`.
- Repo lives at `/var/www/ubair-website`, owned and run by `root`, not `deploy` under `/srv`.
- **nginx speaks HTTP/1.1 only** (no `http2` on `listen 443`, unlike §4 and `.dev`), with
  `worker_connections 768` and the default 75 s keep-alive: the first limit a surge of
  visitors meets (§12, checked 2026-12-07).

nginx **is** configured and matches §4's intent, just under different vhost filenames:

| Vhost (`sites-enabled/`) | `server_name` | Notes |
|---|---|---|
| `ubair` | `www.basinwx.com basinwx.com` + `_` (`default_server`) | certbot cert at `/etc/letsencrypt/live/basinwx.com/` |
| `172-234-249-49.ip.linodeusercontent.com` | the Linode rDNS host | separate certbot cert |

Both proxy to `upstream ubair_app { server 127.0.0.1:3000; }`. Verified end to end:
`https://www.basinwx.com/api/health` → 200.

**Both boxes ingest over the same path: public HTTPS from notchpeak1.** The upload log lines
each box writes (`Access attempt from IP: <ip>, Hostname: <host>`) look different, and on
2026-08-13 that difference was read as two transports. It is not. Corrected 2026-09-23 from the
producer side:

| Box | Logged source IP | Why |
|---|---|---|
| linode-prod | `::ffff:127.0.0.1` until 2026-10-27, `155.101.26.78` since | the `ubair` vhost predated the §4 template and did not pass `X-Forwarded-For`, so the app saw its own loopback peer; the §4 headers were added on 2026-10-27 |
| linode-dev | `155.101.26.78` | nginx sets `X-Forwarded-For` per §4, so the app sees notchpeak1's real address |

Evidence: brc-tools' own log on notchpeak1 shows every primary upload as a POST to
`https://basinwx.com/api/upload/...`; notchpeak1 has no SSH private keys at all, so nothing there
can open a tunnel; and `dataUpload.js` logs the first `X-Forwarded-For` hop when present and the
socket peer otherwise. The 2026-08-25 measurement in §8 (a 1.5 MB multipart probe to `.com`
public answered 401, i.e. it reached the app) already showed the public path carrying prod's
traffic.

Both are accepted by the same rule: `server/routes/dataUpload.js` grants access when
`x-client-hostname` is on the host allowlist, which is `.chpc.utah.edu` unless
`UPLOAD_ALLOWED_HOSTS` in `.env` says otherwise (log line `Access granted via hostname header`).

Consequences, the same on both boxes:

- **If uploads stop, the public path is the whole path**: DNS, certificate, nginx (body limit,
  §8), then the app. There is no SSH path to check on prod. A green public `/api/health` says
  the box is reachable, not that the last push landed; `/api/monitoring/freshness` and, from
  1.5.5, `/api/monitoring/uploads` answer that.
- **If `https://www.basinwx.com` or `https://www.basinwx.dev` is unreachable from outside**
  (expired cert, nginx down, firewall), ingest to that box stops with it. The `deploy` user on
  dev has no `authorized_keys`; nothing from CHPC logs in to either box.
- Both boxes now log the producer's real address (prod since its vhost gained the §4
  `proxy_set_header` lines on 2026-10-27). Access is still granted on `x-client-hostname`.

Ozone-season fan-out depends on both public paths staying up.

nginx on dev is laid out like prod's (the vhost table above; checked with
`ls -l /etc/nginx/sites-enabled/` on 2026-10-27, which settles the old claim that prod's
`sites-enabled/` was empty), under its own names. Prod's `/etc/nginx/nginx.conf` also carried a
stray catch-all `server_name _` block proxying to an unused `:3001`; it was removed the same day:

| Vhost (`sites-enabled/`) | `server_name` | Proxies to |
|---|---|---|
| `basinwx.dev` | `basinwx.dev www.basinwx.dev` | `127.0.0.1:3001` |
| `regtest.basinwx.dev` | preview app (see §9) | — |

Cert `CN=basinwx.dev` valid to **2026-09-20**; `pm2-deploy.service` is `enabled`, so dev's pm2
resurrect survives reboot.

> **Serving caveat — applies to both boxes.** The app serves `public/` straight off the working
> tree, so `git checkout` changes what live traffic sees **immediately**, before any pm2
> restart. Never check out another branch in a live repo to inspect or stage it. Use
> `git worktree add /tmp/staging <branch>` instead, which leaves the deployed tree untouched.

### 1b. Target topology

The layout the rest of this runbook assumes. **linode-dev already matches this table** (verified
2026-08-13 — the dev row here and in §1a are the same values). Production has **not** been
migrated to it.

| Role | Branch | Domain | pm2 app name | Typical port | Repo path |
|---|---|---|---|---|---|
| Production | `ops` | `www.basinwx.com` | `basinwx-ops` | `3000` | `/srv/ubair-website` |
| Rehearsal mirror | `dev` | `www.basinwx.dev` | `basinwx-dev` | `3001` | `/srv/ubair-website` |

- Runtime: Node.js under pm2, started as the `deploy` user.
- TLS: nginx reverse proxy, Let's Encrypt certs under `/etc/letsencrypt/live/<domain>/`.
- pm2 app name is **derived from the checked-out branch** (`git rev-parse --abbrev-ref HEAD`), overridable via `PM2_APP_NAME`. See `ecosystem.config.cjs`.
- `www.basinwx.dev` is a **rehearsal mirror** of production: it receives the same CHPC data via fan-out upload, but runs whichever branch is checked out. Merging a PR into `dev` is the dry-run before promoting to `ops`.

### 1c. Migrating production to the target layout

Not part of a routine deploy, and never while pipeline testing is in flight. The `PM2_APP_NAME`
override exists so `ecosystem.config.cjs` can be adopted *before* committing to a rename —
`PM2_APP_NAME=ubair-site pm2 start ecosystem.config.cjs` reproduces today's app identity from
the config file. Renaming afterwards is `pm2 delete` + `pm2 start` + `pm2 save`, which means
brief downtime and a re-run of `pm2 startup`; verify the app survives a reboot before walking
away.

## 2. Deploy vs sudo — user boundary

| Acts as `deploy` (no sudo) | Needs `sudo` |
|---|---|
| `git pull`, `git checkout` | `nginx -t`, `systemctl reload nginx` |
| `npm install`, `npm run` | `certbot ...` |
| `pm2 start/reload/save/logs` | `systemctl` (incl. `pm2-deploy` unit setup) |
| read/write `/srv/ubair-website` | write `/etc/nginx/`, `/etc/letsencrypt/` |
| read `.env` | `chmod`/`chown` under `/etc` |

Keep both boxes consistent with this split. `deploy` must own `/srv/ubair-website` recursively.

**Production does not currently follow this split** — it runs as `root` out of
`/var/www/ubair-website` (§1a). This section describes the target, not today.

## Dependency installation

`package-lock.json` is currently gitignored. Use `npm install` for deployments and
previews; `npm ci` requires a lockfile and fails on a clean clone. A tracked lockfile
policy is separate follow-up work. Install dependencies whenever package.json changes.

## 3. Fresh-box bring-up

One-time per server. Substitute `<domain>` = `basinwx.dev` or `basinwx.com`, `<port>` = matching value.

```bash
# 3.1 Clone and permissions
sudo mkdir -p /srv/ubair-website
sudo chown -R deploy:deploy /srv/ubair-website
sudo -u deploy git clone https://github.com/Bingham-Research-Center/ubair-website.git /srv/ubair-website
cd /srv/ubair-website
sudo -u deploy git checkout <dev|ops>

# 3.2 Install
sudo -u deploy npm install

# 3.3 Environment
sudo -u deploy cp .env.example .env
sudo -u deploy $EDITOR .env           # fill in DATA_UPLOAD_API_KEY, UDOT_API_KEY, etc.
sudo chmod 600 /srv/ubair-website/.env
sudo chown deploy:deploy /srv/ubair-website/.env

# 3.4 Obtain TLS cert (nginx plugin will also write a baseline vhost; we'll overwrite it next)
sudo certbot certonly --nginx -d <domain> -d www.<domain>
sudo ls -l /etc/letsencrypt/live/<domain>/    # verify fullchain.pem + privkey.pem exist

# 3.5 Install the nginx vhost (template below)
sudo $EDITOR /etc/nginx/sites-available/<domain>
sudo ln -sf /etc/nginx/sites-available/<domain> /etc/nginx/sites-enabled/<domain>
sudo nginx -t
sudo systemctl reload nginx

# 3.6 Start the app under pm2
sudo -u deploy bash -lc 'cd /srv/ubair-website && pm2 start ecosystem.config.cjs'

# 3.7 Persist pm2 across reboots (run the exact command pm2 emits, not the template below)
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u deploy --hp /home/deploy
sudo -u deploy bash -lc 'pm2 save'

# 3.8 Validate
curl -I http://127.0.0.1:<port>/            # expect 200
curl -I https://www.<domain>/                # expect 200 (HTTP/2)
```

## 4. nginx vhost template

Save as `/etc/nginx/sites-available/<domain>`, substitute `<domain>` and `<port>`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name <domain> www.<domain>;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name <domain> www.<domain>;

    ssl_certificate /etc/letsencrypt/live/<domain>/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/<domain>/privkey.pem;

    # REQUIRED for ingest. nginx defaults to 1m; HRRR forecast run files are ~1.5 MB
    # each, so without this nginx returns 413 before Express ever sees the upload —
    # and the small companion index file still gets through, which makes the pipeline
    # look alive. See the 413 gotcha in §8.
    client_max_body_size 32m;

    location / {
        proxy_pass http://127.0.0.1:<port>;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }
}
```

If certbot stored the cert under a different directory name, check `sudo ls -l /etc/letsencrypt/live/` and update the `ssl_certificate*` paths accordingly.

## 5. Routine operations

### Pull a new commit into the running branch

```bash
sudo -u deploy bash -lc 'cd /srv/ubair-website && git pull && npm install && pm2 reload ecosystem.config.cjs --update-env && pm2 save'
```

### Swap the dev box to a feature branch for a demo

```bash
sudo -u deploy bash -lc '
  cd /srv/ubair-website &&
  git fetch --all &&
  git checkout <feature-branch> &&
  npm install &&
  # Delete only our own branch-derived pm2 apps. Never "pm2 delete all" — it
  # nukes unrelated apps running under the same deploy user.
  for app in $(pm2 jlist | python3 -c "import json,sys; print(\"\\n\".join(a[\"name\"] for a in json.load(sys.stdin) if a[\"name\"].startswith(\"basinwx-\")))"); do
    pm2 delete "$app"
  done &&
  pm2 start ecosystem.config.cjs &&
  pm2 save
'
```

Swap back to `dev` with the same sequence. The pm2 app name auto-becomes `basinwx-<branch>`.

### Pruning old uploads (#168)

Nothing removes uploaded files by itself. `scripts/prune-static.js` lists what is past its keep
window and, only with `--apply`, removes it:

```bash
node scripts/prune-static.js                 # dry run: one line per product, nothing removed
node scripts/prune-static.js --days 14       # what if every window were 14 days? (dry run only)
node scripts/prune-static.js --apply         # remove what the dry run lists
```

- **The windows are `RULES` in the script**, so the policy changes by pull request: 30 days for
  observations, station metadata, road forecasts and the HRRR forecasts (cut R4, JRL
  2026-11-20), and for `images` (JRL 2026-12-14: no page reads a PNG); 2 days for the 7-day
  ozone files, which each hold the whole week; 30 days too for the airport files
  (`airport_wx`, NBM, REFS) and GEFS precipitation (JRL 2026-12-23), whose pages read the
  newest file. Clyfar's JSON, outlooks and `llm_outlooks` are kept for ever until a window is
  chosen: the air-quality forecast page offers every Clyfar run on disk. Ffion's text and the
  aircraft files are kept too, until John sets close, warm and active storage (2026-12-18).
- **Never removed:** the newest file of each product, a file with no time stamp in its name,
  indexes and `latest*.json`, and any file git tracks. Age is the stamp in the name, not mtime.
- **`.dev` prunes itself daily; prod does not yet.** On 23 Dec 2026, on John's word, `--apply`
  ran on `.dev` for the first time (2,399 of 36,661 files, 223.1 MB) and `deploy`'s crontab
  took `17 9 * * * cd /srv/ubair-website && /usr/bin/node scripts/prune-static.js --apply >>
  /home/deploy/logs/prune-static.log 2>&1`. On prod `--apply` has not been run and no cron is
  installed: each is John's to do there, as root. Measured dry on
  2026-11-21: `.dev` would lose 107,518 of 128,249 files and get back 3.9 GB of 5.6 GB; `.com`
  would lose about 186,500 files by name (its sizes cannot be seen from outside). **Measured
  dry on `.com` itself on 2026-12-18** (305,990 files and 19 GB under `public/api/static`, the
  disk at 29 of 49 GB): these rules would remove 234,471 files and free 15.9 GB, 8.7 GB of it
  the images; v2.5.3's rules, which keep the images, 203,310 files and 7.1 GB. Run as the
  user that owns the files: `deploy` on dev, `root` on prod.
- Run it from the box's own checkout; it finds `public/api/static` beside itself. A day's
  uploads on prod were 110 to 124 MB (15 to 17 Dec 2026), so monthly is often enough.

### Certificate renewal

certbot installs a systemd timer that renews automatically. Verify:

```bash
systemctl list-timers | grep certbot
sudo certbot renew --dry-run
```

If nginx isn't reloading after renewal, check `/etc/letsencrypt/renewal-hooks/deploy/` for a reload hook, or add one:

```bash
echo -e '#!/bin/sh\nsystemctl reload nginx' | sudo tee /etc/letsencrypt/renewal-hooks/deploy/nginx-reload
sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/nginx-reload
```

## 6. "Did this work?" — ordered sanity checklist

Run these top-to-bottom when the browser shows an unexpected response. First failing step is the diagnosis.

**Step 0, from anywhere with python3:** `scripts/probe.py` (defaults to both boxes) prints DNS,
certificate days left, version/commit/start time, whether `npm install` ran, per-dataType
freshness and, with `DATA_UPLOAD_API_KEY` in the environment, the last upload attempts. It is
the outside view only; the steps below need a shell on the box.

```bash
# 6.1  Right branch?
cd /srv/ubair-website && git branch --show-current

# 6.2  pm2 process online and named correctly?
pm2 list                                       # expect: basinwx-<branch>, status online

# 6.2a Is the pm2 process the one holding the port? A second launcher can win the boot race
#      and serve the site without .env while pm2 crash-loops behind it (§8).
PORT=$(grep -E '^PORT=' /srv/ubair-website/.env | cut -d= -f2)
ss -ltnp "sport = :${PORT}"                    # expect: one node, started by pm2, as deploy
pm2 describe basinwx-<branch> | grep -E 'restarts|uptime'   # expect: restarts not climbing
curl -fsS http://127.0.0.1:${PORT}/api/health/ingest        # expect: 200, "ok":true

# 6.3  pm2 survives reboot?
systemctl list-unit-files | grep pm2           # expect: pm2-deploy.service  enabled
# If empty: sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u deploy --hp /home/deploy

# 6.4  .env locked down?
ls -l /srv/ubair-website/.env                  # expect: -rw-------  deploy deploy

# 6.5  App responding internally?
PORT=$(grep -E '^PORT=' /srv/ubair-website/.env | cut -d= -f2)
curl -I http://127.0.0.1:${PORT}/              # expect: HTTP/1.1 200

# 6.6  nginx config valid?
sudo nginx -t

# 6.7  nginx listening on both 80 and 443?
ss -tlnp | grep -E ':(80|443)\b'

# 6.8  Cert present and not near expiry?
sudo certbot certificates                      # expect: > 30 days to expiry

# 6.9  External HTTPS OK?
curl -I https://www.<domain>/                  # expect: HTTP/2 200

# 6.10 Large uploads survive nginx? (413 here = client_max_body_size unset; see §8)
#      Must be multipart -- a raw JSON body trips express.json()'s 100 kb default and
#      returns 500 on a perfectly healthy box.
python3 -c "import json; open('/tmp/big.json','w').write(json.dumps({'pad':'a'*1500000}))"
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<domain>/api/upload/forecasts \
     -F 'file=@/tmp/big.json;filename=probe.json'                      # want 401, not 413

# 6.11 Does the newest index reference files that actually exist?
#      (a "yes" to /api/health plus a fresh index still permits a dead producer)
curl -fsS https://<domain>/api/static/forecasts/forecast_hrrr_surface_layers_index.json \
  | python3 -c 'import json,sys; [print(r["filename"]) for r in json.load(sys.stdin)["runs"]]' \
  | while read f; do
      code=$(curl -s -o /dev/null -w '%{http_code}' "https://<domain>/api/static/forecasts/$f")
      echo "$code $f"   # any 404 => run files are being dropped, index is lying
    done

# 6.12 Recent pm2 log history clean?
pm2 logs basinwx-$(git -C /srv/ubair-website branch --show-current) --lines 50 --nostream
```

## 7. CHPC data fan-out

CHPC runs `scripts/chpc_uploader.py` and the brc-tools producers (`brc_tools/download/push_data.py` and the scripts built on it; cron lines, env exports and pitfalls live in that repo's `docs/CHPC-REFERENCE.md` and `docs/WEBSITE-INTEGRATION.md`). The uploader consumes **`BASINWX_API_URLS`** (comma-separated). First URL is **primary** — its failure fails the job. Remaining URLs are **best-effort mirrors** — failures emit a loud WARN but the job still exits 0.

Recommended CHPC env:

```bash
export BASINWX_API_KEY="..."   # must equal DATA_UPLOAD_API_KEY in the target box's .env.
                               # NB: on the servers' own .env files these two keys do NOT
                               # match each other — see §8. Only the value CHPC sends matters.
export BASINWX_API_URLS="https://basinwx.com,https://basinwx.dev"
```

To temporarily stop mirroring to dev (e.g., during dev-side maintenance), drop `basinwx.dev` from the list. To upload **only** to dev (e.g., testing a pipeline change), set `BASINWX_API_URLS="https://basinwx.dev"` alone.

> **Two upload code paths exist on CHPC, and only one fans out.**
> `load_config_urls()` in `brc-tools/brc_tools/download/push_data.py` honours the
> list above. `load_config()` returns *only the first URL*, and
> `clyfar/export/to_basinwx.py` reads the **singular** `BASINWX_API_URL`.
> Anything on those paths silently reaches `.com` alone. If a dataType is missing
> from `.dev`, check which loader its producer calls before suspecting the network.

**Fan-out coverage as measured on linode-dev, 2026-08-13** (counted from upload-log lines, not
inferred). Earlier docs said observations + metadata were the *only* dataTypes reaching `.dev`;
that is no longer true — `forecasts` and `road-forecast` began arriving on 2026-08-13. Re-measure
before repeating any version of this claim:

| dataType | Arriving on `.dev`? | Uploads, all-time | Uploads, last 24h |
|---|---|---|---|
| `metadata` | yes | 31 773 | 525 |
| `observations` | yes | 31 553 | 520 |
| `road-forecast` | yes — **new 2026-08-13** | 2 | 2 |
| `forecasts` | yes — **new 2026-08-13** | 2 | 1 |
| `outlooks` | **no — never uploaded** (see trap below) | 0 | 0 |
| `images` | **no — never uploaded** | 0 | 0 |
| `llm_outlooks` | **no — never uploaded** | 0 | 0 |
| `timeseries` | **no — never uploaded** | 0 | 0 |

`images` / `llm_outlooks` are the ones still stuck on a non-fanning loader; `timeseries` has no
producer yet. Reproduce with:

```bash
grep -a 'File uploaded' ~/.pm2/logs/basinwx-dev-out.log \
  | grep -ao 'Type: [a-z-]*' | sort | uniq -c | sort -rn
```

> **Trap: `/api/monitoring/freshness` reports `outlooks` as `"fresh"` with `ageMinutes: 0` on a
> box that has never received a single `outlooks` upload.** Freshness is computed from the
> newest file in the dataType's directory, and `outlooks_list.json` is an **index the server
> regenerates itself** every few minutes — so its mtime is always ~now regardless of whether any
> producer is feeding the directory. On dev the actual content behind that green status is
> sample/template files dated 2026-04-17. Any dataType whose directory holds a
> server-regenerated index can mask a dead producer this way; confirm against the upload log
> (`Type: <dataType>`) before trusting a `fresh` verdict.

## 7a. Reading the dev/ops split

`.dev` is not a staging toy — it takes the same CHPC fan-out as `.com` and is
where stakeholder demos happen. The two boxes deliberately run different branches,
so the first question in any investigation is *which box am I actually looking at*.

**Version tells you.** `GET /api/health` reports `version` and `manifestVersion`:

```bash
curl -fsS https://www.basinwx.com/api/health   # -> "version": "1.6.3"     (tag v1.6.3)
curl -fsS https://www.basinwx.dev/api/health   # -> "version": "1.6.4-dev"
```

Since 1.5.5 the same response also carries `commit`, `branch`, `startedAt` and
`vendorAssets`, which together verify a deploy from outside: `version` is what
`package.json` claims, `commit` is what `git pull` actually landed, `startedAt` moves only
when pm2 restarted, and `vendorAssets.ok: false` means `npm install` was skipped (the
roads page serves Leaflet, markercluster and Font Awesome out of `node_modules`). For
"did my push land?", `GET /api/monitoring/uploads` with the upload key in `x-api-key`
lists the last attempts the app saw, rejected ones included, with source IP and
`x-client-hostname`. `scripts/probe.py` runs all of this for both boxes.

`dev` always carries the *next* version with a `-dev` suffix. The dev→ops
promotion PR strips the suffix, `ops` gets tagged `v<version>`, and `dev`
immediately bumps to the next `-dev`. The two boxes therefore never report the
same string. `manifestVersion` is `DATA_MANIFEST.json`'s version — the one number
brc-tools and this repo both agree on, bumped MINOR for additive dataTypes and
MAJOR when a field or unit changes (which requires a matching brc-tools release
*before* promotion).

**A dataType can exist on `dev` and not on `ops`.** `server/uploadPolicy.js`
holds one fixed list of accepted dataTypes (`UPLOAD_DATA_TYPES`); nothing in it
looks at the branch or the host. The two boxes differ only because each runs
the version of that file its branch carries. So a producer pushing a dataType
that was added on `dev` and has not been promoted gets a 400 from `.com` while
`.dev` accepts it. That is the intended behaviour, not a bug — it stops
half-built features reaching production — but it ends at the promotion, not at
a switch: once `ops` has the list entry and the page code, a file sent to both
boxes shows on production at once. (The 400 dates from 1.7.3. A box on an older
version stores an unknown dataType unchecked, in a directory named as the
request named it, which is one more reason to pin.) The corresponding CHPC-side
convention lives in
`brc-tools/docs/WEBSITE-INTEGRATION.md`: a cron wrapper pins
`BASINWX_API_URLS="https://basinwx.dev"` **if and only if** its consumer is on
`dev` but not yet on `ops`, and is unpinned in the brc-tools PR that follows the
promotion.

So the steady state is a loop, not a resting point:

1. Feature lands on `dev`; its producer's wrapper is pinned to `.dev`.
2. Rehearse on `.dev` with real data and no production risk.
3. Promote `dev`→`ops`, tag, unpin the wrapper.
4. Bump `dev` to the next `-dev`.

The pin and the `-dev` suffix are the two visible markers of "ahead of
production". Keep them in step: a wrapper still pinned after its consumer reached
`ops` is merely stale, but an *unpinned* wrapper whose consumer is dev-only will
400 against `.com` every cycle.

**After merging into `dev`**, on the dev box: `git pull && pm2 restart basinwx-dev`
(as `deploy`, in `/srv/ubair-website`), then re-check `/api/health` for the expected version and
`/api/monitoring/freshness` for per-dataType staleness. `PREVIEW_MODE=true` gates
background refresh and report emails, so preview apps don't double-burn upstream
quotas — see §9.

## 8. Known gotchas

- **`.dev` TLDs are HSTS-preloaded.** Browsers refuse plain HTTP. The nginx template above returns 301 → HTTPS which is required, not a nice-to-have.
- **`deploy` vs. `sudo` user.** pm2's state (`~/.pm2/`) lives in `deploy`'s home. Never run pm2 as root or any other user, or you end up with two separate daemons and mystifying "process not found" behaviour.
- **pm2 startup unit.** Without it, a reboot silently loses the site. Step 3.7 is not optional.
- **A restart nobody ran is usually needrestart** after a libc6 or libstdc++6 upgrade: root's
  `/var/log/unattended-upgrades/unattended-upgrades-dpkg.log` says so (`apt/history.log` lists
  only the packages), and pm2's systemd unit brings the apps back from its saved dump. A new
  kernel takes a reboot (JRL's, with sudo): restarting pm2 does not load it.
- **A second launcher wins the boot race (prod, 2026-10-26 → 27).** Linode rebooted prod from
  outside (an ACPI power-key event, 343 days after the previous boot). A pre-pm2 unit,
  `ubair-website.service`, was still enabled and started `server/server.js` as `www-data` two
  seconds before `pm2-root.service` resurrected `ubair-site`. That copy could not read `.env`
  (root, 0600; dotenv says nothing) and could not write to five of the seven upload directories,
  so **every upload answered 500 "API key not configured" for 24 hours**. Meanwhile pm2's copy
  died on `EADDRINUSE :3000` about 2.5 times a second (222k restarts, CPU pinned, 570 MB of
  logs), because the hand-started app had no restart backoff. Nothing alerted: `/api/health`
  stayed `success:true`, `probe.py` said `RESULT: ok` because staleness only warned, and the
  report email was never configured on prod. It also starved `.dev`: the producer's observations
  job stops when its metadata push to the primary fails, so `.dev` lost observations too while
  its other dataTypes kept arriving.

  What now stops a repeat: the unit is deleted; prod runs from `ecosystem.config.cjs`
  (`exp_backoff_restart_delay`); since 1.5.5 a copy that cannot read `.env` exits before
  binding, `/api/health` carries `ingest.ready`, `/api/health/ingest` answers 503 when uploads
  cannot succeed or none has landed for 30 minutes, and `probe.py` FAILs on observations older
  than an hour. Point an external uptime monitor at `https://www.basinwx.com/api/health/ingest`,
  because a monitor inside the box shares its failure. After any reboot, run step 6.2a.
- **Heap default.** Node defaults to ~1.5 GB old-space but Linode boxes can OOM under concurrent loads. `ecosystem.config.cjs` sets `max_memory_restart: 512M` as a guardrail; if you see repeated restarts, investigate logs before raising the ceiling.
- **nginx `client_max_body_size` (the silent-413 trap).** nginx's default body limit is **1 MB**. CHPC's forecast bundle is many ~1.5 MB run files *plus* a ~3 KB `<product>_index.json` that lists them. With the limit unset, nginx 413s every run file while passing the index — so `/api/filelist/forecasts` and the index both keep updating, `pipeline_summary.json` records "success", and the dataType looks merely *slightly* stale rather than dead. This is what happened on **linode-dev**: forecast run files stopped landing on **2026-04-27** and were not noticed until **2026-08-25**, because the index refreshed hourly the whole time. The uploads never reach Express, so nothing appears in pm2 logs either — only nginx's access log shows the 413. Confirm with a synthetic body rather than trusting a green `/api/health`:

  ```bash
  # Probe the REAL producer path: multipart/form-data, as multer's upload.single('file')
  # and chpc_uploader.py's requests `files=` both use.
  python3 -c "import json; open('/tmp/big.json','w').write(json.dumps({'pad':'a'*1500000}))"
  curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<domain>/api/upload/forecasts \
       -F 'file=@/tmp/big.json;filename=probe.json'
  # 401 = reached the app, auth declined it -> nginx is fine (this is what .com returns).
  # 413 = stopped at nginx -> client_max_body_size is unset.
  ```

  **There is a script for this**: `scripts/fix-nginx-body-size.sh`. It writes a drop-in at
  `/etc/nginx/conf.d/upload-body-size.conf` (http level, inherited by every server block —
  your vhosts are never edited), validates with `nginx -t`, rolls itself back if that fails,
  reloads, then re-probes. `--check` probes without root or changes; `--revert` undoes it.

  ```bash
  sudo ./scripts/fix-nginx-body-size.sh            # apply
  ./scripts/fix-nginx-body-size.sh --check         # probe only
  ```

  Note `systemctl reload nginx` is **graceful** — old workers keep the old limit until their
  connections drain, so a probe fired immediately after a reload can report 413 on a fix that
  worked. This produced a false failure on the first real run. The script retries for ~15s;
  if you reload by hand, re-probe before concluding anything.

  **Do not probe this with a raw JSON body.** `server.js` mounts `express.json()` with no
  `limit`, so its default is **100 kb** and anything larger raises an unhandled
  `PayloadTooLargeError` — the box answers **500** and looks broken when it is healthy.
  That is a red herring, not the ingest path: real uploads are multipart, and multer's own
  ceiling is 10 MB. Measured 2026-08-25: multipart 1.5 MB gives 413 on `.dev` public,
  401 on `.dev` loopback, 401 on `.com` public.

- **Secrets in scripts.** The CHPC setup script must read `DATA_UPLOAD_API_KEY` from env, not carry it as a literal. If you rotate the key, rotate it in the server `.env` files and on CHPC at the same time.
- **`BASINWX_API_KEY` ≠ `DATA_UPLOAD_API_KEY` in `.env` — on *both* boxes** (verified 2026-08-13: prod, then dev; on dev the two are not even the same length). On prod there is also a `.env` comment claiming they match — it is wrong; dev has no such comment, just a stale commented-out `DATA_UPLOAD_API_KEY` on line 5 that no longer matches the live one. **Ingest is unaffected** — the server only ever validates `DATA_UPLOAD_API_KEY`, and dev has been accepting CHPC uploads continuously with zero denials. But `scripts/chpc_uploader.py` reads `BASINWX_API_KEY`, so running the uploader *from a server* as a self-test returns **401 and looks exactly like an auth regression when nothing is broken**. Check this before debugging any 401. The only thing that must be true is that each box's `DATA_UPLOAD_API_KEY` equals the key CHPC fans out to it — on dev that is confirmed by live uploads landing, not by reading the file.

- **The bare `basinwx.com` once resolved to two addresses** (Namecheap's URL forwarder
  `192.64.119.30` beside the Linode box, observed 2026-09-23). Fixed: on 2026-11-21 it resolves
  to `172.234.249.49` only and answers HTTPS 200. Producers still target `www.`.
  `scripts/probe.py` warns if the stray record ever comes back.

## 9. Per-user branch previews

Preview apps let a developer's feature branch run live on its own subdomain (`<subdomain>.basinwx.dev`) without disturbing the main `dev` deployment. Configuration is in `preview-apps.json` at the repo root.

### Managing previews (as `deploy` user on the dev box)

```bash
# Start Quinten's sports preview on port 3002 at sports.basinwx.dev
scripts/manage-previews.sh up quinten

# Get the nginx vhost config
scripts/manage-previews.sh nginx quinten | sudo tee /etc/nginx/sites-available/sports.basinwx.dev
sudo ln -s /etc/nginx/sites-available/sports.basinwx.dev /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# Obtain TLS cert (must succeed before HTTPS will work)
sudo certbot certonly --nginx -d sports.basinwx.dev
sudo systemctl reload nginx

# Pull latest commits from the feature branch
scripts/manage-previews.sh update quinten

# Tear down when no longer needed
scripts/manage-previews.sh down quinten

# List all configured previews + pm2 status
scripts/manage-previews.sh status
```

### How it works

1. `up` creates a `git worktree` of the feature branch at `/srv/ubair-website-preview-<user>` (sibling to the main repo).
2. The worktree's `public/api/static` is symlinked to the main dev repo's so the preview shows live CHPC data.
3. A `.env` is created with `PORT=<preview port>` and `PREVIEW_MODE=true` (disables background refresh and report emails).
4. `npm install` installs dependencies, then `pm2 start ecosystem.config.cjs` launches the app.
5. The pm2 app name is derived from the branch name by `ecosystem.config.cjs` — e.g. `basinwx-quinten-changes`.

### Adding a new user / preview

Add an entry to `preview-apps.json` (choose a port not used by any other process — ops=3000, dev=3001, 3002 the parked roads stack, 3003 the `theme.basinwx.dev` spare slot), then open a PR.

```json
{ "user": "<name>", "branch": "feature/<name>-<topic>", "port": 3004, "subdomain": "<name>" }
```

### Notes

- Preview apps do **not** receive CHPC uploads — they read static data from the dev server's shared directory. Do not add a preview URL to `BASINWX_API_URLS`.
- **PREVIEW_MODE must be in the branch code, not just the `.env`.** The gate is a guard inside `server/server.js` that checks `process.env.PREVIEW_MODE`. Setting `PREVIEW_MODE=true` in a preview's `.env` only works if the feature branch already contains the gate (merged from `dev`). Until the branch syncs, the preview will still run `backgroundRefresh` + `reportEmailService` and double-poll UDoT / duplicate report emails.
  - **Workaround when the branch is not yet synced with dev:** before running `up`, or immediately after, edit `/srv/ubair-website-preview-<user>/.env` and blank the relevant keys — e.g. `UDOT_API_KEY=` and `REPORT_EMAIL_ENABLED=false` — then `scripts/manage-previews.sh update <user>` (or `pm2 restart <pm2_name>`) to pick them up. Restore them after the branch has synced and `PREVIEW_MODE` is doing its job.
- Ports are hardcoded in `preview-apps.json`; update the file and the nginx vhost if you need to change a port.

## 10. Gotcha — SSH pubkey auth rejects `ssh-rsa` (observed 2026-08-13)

`/var/log/auth.log` on linode-prod shows, on an hourly `:24` schedule:

```
sshd[...]: userauth_pubkey: signature algorithm ssh-rsa not in PubkeyAcceptedAlgorithms [preauth]
```

OpenSSH 8.8+ disables the SHA-1 `ssh-rsa` signature algorithm by default. Any producer or cron
still offering an RSA key with a SHA-1 signature will fail authentication **silently from the
client's perspective** — it just looks like the job stopped working.

This matters here because CHPC delivers uploads over SSH (§1a). Check this before blaming the
app, nginx, or the API key.

Fixes, in order of preference:

1. **Re-key the client to Ed25519** — `ssh-keygen -t ed25519` on the producer, install the
   public key in the target's `authorized_keys`. Best long-term answer.
2. **Have the client offer SHA-2 with the existing RSA key** — modern clients negotiate
   `rsa-sha2-256`/`rsa-sha2-512` automatically; an old client may need upgrading.
3. **Re-enable SHA-1 on the server (last resort, weakens auth):** add to `/etc/ssh/sshd_config`
   and reload sshd:
   ```
   PubkeyAcceptedAlgorithms +ssh-rsa
   HostkeyAlgorithms +ssh-rsa
   ```

Confirm which key the failing job uses before changing anything — `sshd -T | grep -i pubkey`
shows the server's current accepted list.

**On linode-dev (checked 2026-08-13): same server-side policy, but it cannot break dev's
pipeline.** dev runs OpenSSH 9.6p1; `/etc/ssh/sshd_config` sets no `PubkeyAcceptedAlgorithms`
and `/etc/ssh/sshd_config.d/` is empty, so the SHA-1-disabled default applies exactly as on
prod. The difference is that **dev has no SSH ingest to break** — `deploy` has no
`authorized_keys` file at all and CHPC POSTs to dev over public HTTPS (§1a). So an `ssh-rsa`
rejection on dev would affect a human operator's login, never the data feed.

Not yet confirmed on dev: whether `/var/log/auth.log` actually carries the hourly rejection
line. Reading it needs `sudo` (the `deploy` user is in the `sudo` group but has no passwordless
rule, and is not in `adm`), so it was left for an operator:

```bash
sudo grep 'not in PubkeyAcceptedAlgorithms' /var/log/auth.log | tail
```

## 11. Gotcha — the box is exposed to SSH brute force

`/var/log/auth.log` shows continuous credential stuffing against `root` and common usernames
from many IPs (dozens of failures per hour). All observed attempts failed, but password auth on
`root` over the public internet is a standing risk on a box that also holds the pipeline API key.

Worth doing, independent of any deploy: set `PermitRootLogin prohibit-password` and
`PasswordAuthentication no` in `/etc/ssh/sshd_config` (confirm key-based access works first),
and consider fail2ban plus a Linode firewall rule restricting port 22 to known ranges.

### 11a. linode-dev — hardened 2026-08-13. **linode-prod still is not.**

Dev was found in the same exposed state as prod and fixed the same day:

| Setting | dev, before | dev, now | prod |
|---|---|---|---|
| `PermitRootLogin` | `yes` | **`prohibit-password`** | `yes` — still to do |
| `PasswordAuthentication` | `yes` | **`no`** | `yes` — still to do |
| `fail2ban` | inactive | **active + enabled** | still to do |

Verified after the change: sshd offers `Permission denied (publickey)` only — password auth is
genuinely off, not just edited in the file. `deploy` authenticates with an ed25519 key; root has
no password path in. `/etc/ssh/sshd_config.d/` is empty, so `/etc/ssh/sshd_config` is
authoritative on this box.

**Prod is now the weaker of the two.** It still permits root password login from the open
internet while holding the live pipeline key. Apply §11 there next.

#### Two traps if you repeat this on prod

1. **The unit is `ssh`, not `sshd`.** `sudo systemctl reload sshd` fails with `Unit
   sshd.service not found` — and it fails *after* you have already edited the config, so it is
   easy to believe nothing happened when in fact the change is staged and live-on-next-restart.
2. **Install the key first, and prove it works, before reloading.** On dev the config was edited
   while `deploy` had no `authorized_keys` at all; only the failed reload (trap 1) kept password
   auth alive long enough to fix it. A reboot alone would have applied the config and locked
   everyone out — `ssh.socket` is enabled at boot, so new connections read the config fresh.

Correct order, from the **client**, while password auth still works:

```bash
ssh-keygen -t ed25519                 # only if you have no key yet
ssh-copy-id <user>@<host>
ssh <user>@<host>                     # MUST succeed with no password prompt
# only now, on the server:
sudo systemctl reload ssh             # 'ssh', not 'sshd'
```

Keep the original session open until a *new* one authenticates. Confirm which methods the
server offers with:

```bash
ssh -o BatchMode=yes <user>@127.0.0.1 true   # want: "Permission denied (publickey)."
```

#### Scale of the traffic this was stopping

Measured on dev 2026-08-13, before hardening:

```
$ sudo grep -c 'Failed password for root' /var/log/auth.log
12980
```

**~13 000 failed root password attempts in a single log rotation.** That is the volume that was
hitting an unrated-limited box with `PermitRootLogin yes` and a live `DATA_UPLOAD_API_KEY` on
disk. Not background noise — sustained credential stuffing.

Assume prod is seeing the same order of magnitude; it is still in that state. Re-run the same
command there to get its number before deciding how urgent §11 feels.

## 12. Capacity under a traffic surge (measured on prod, 2026-12-07, v2.3.0)

What a sudden rise in visitors costs, and where prod gives way first. Measured on the box by
loopback through nginx, one request at a time, with CPU read from `/proc/<pid>/stat`; traffic
from 14 days of nginx logs. The recommendation is in the README ("Server resources"). Measure
again after a change to `/api/road-weather`, the roads page's timers, the analytics or nginx.

**The box.** Linode 2 GB shared: 1 vCPU, 2 GB RAM and 512 MB swap, 49 GB disk with 20 GB free.
The app's RSS is about 180 MB (pm2 restarts it at 512 MB) and about 1.2 GB is available; a
Claude Code session on the box takes about 350 MB of that. Idle, the app uses under 1% CPU.

**Today's traffic.** 10,000 to 21,000 requests and 1,200 to 1,500 addresses a day, mostly bots
and scanners. `/roads` has 5 to 99 browser views a day and the homepage about 200. The busiest
second in the 14 days was 206 requests, from a scanner, with no 5xx.

**One request, in Node CPU:**

| Request | CPU | Size | |
|---|---|---|---|
| `/api/road-weather` | 83 ms | 55 kB gzip, 453 kB raw | rebuilt on every request: the blend of 30 stretches and 149 cameras (78 ms) and gzip (5 ms), though its inputs change every 5 min |
| `/api/filelist/observations` | 86 ms | 268 kB gzip | lists 103,000 files and grows daily; no current page asks it |
| Any other API route | 1 to 6 ms | under 10 kB | |
| A static file; a 304 | 1.5 to 2 ms; 0.75 ms | | `/public` is sent `max-age=0`, so every view revalidates each file |
| A TLS handshake (nginx) | 1.2 ms | | prod speaks HTTP/1.1 only, so a browser opens up to six |
| Analytics bookkeeping, on every page and API request, bots' too | 1.2 ms today (in the rows above); 3 ms with 1,500 visitors and 3,000 paths in the day, 12 ms with 7,000 and 10,000, 68 ms with 35,000 and 40,000, 231 ms with 150,000 and 100,000 | | rereads, parses and rewrites the day's whole summary (`logs/analytics/daily_summary.json`, 65 kB today), one request at a time. It keeps every visitor's id and every distinct path, uncapped, until 00:00 UTC; a restart does not clear it |

**One visitor:**
- A first `/roads` view (199 real browser loads in the logs): median 64 requests and 483 kB,
  about **200 ms of CPU**. A homepage view: about 22 requests and 45 ms.
- A `/roads` tab left open, in v2.3.0: `/api/road-weather` and three small reads every 5 min,
  hidden or not, about **0.3 ms of CPU a second per tab**. #533 stops hidden tabs.
- **0.7 Open-Meteo lookups per view**, from three callers (13 days of browser requests, split
  by coordinates on 8 Dec): camera clicks 0.62 a view (274, at 67 cameras), road clicks 0.08
  (37, every one a new point) and the summary cards' fixed point (20).

**Where it gives way, in order.** Assumed: the busiest minute carries three times the hour's
average, and a tab stays open 15 minutes.

1. **nginx connections.** `worker_connections 768` (the workers may hold 1,024 files), HTTP/1.1
   and the default 75 s keep-alive: a first view holds about six connections for 75 s and an
   open tab about 0.5. New visitors are refused from about **1.5 first views a second**
   (about 5,000 in an hour), sooner with many tabs open.
2. **CPU.** One core at 200 ms a first view and 0.3 ms a second per open tab is full at about
   **2 first views a second** (7,500 in an hour). Every response then waits, CHPC's uploads
   included: the storm that brings visitors can also stop the data.
3. **The analytics summary, as the day fills.** A first view records 14 requests (the page and
   a median of 13 API calls) and an open tab 4 every 5 min, and each one rewrites the summary
   (table above). By the busy hour of a Basin event (about 3,500 visitors so far that day) it
   adds about 8 ms to each, and CPU fills at about 1.5 first views a second, not 2. By midday of
   a statewide day it costs about 40 ms a request and can do about 26 a second against 70
   arriving: the core goes to it, its queue grows by about 45 entries (some 0.5 to 1 kB each) a
   second, and pm2's 512 MB restart clears the queue within a few hours but not the file.
4. **Open-Meteo.** The free API allows under 10,000 calls a day, 5,000 an hour and 600 a
   minute, for non-commercial use, counted by IP address. A request for more than 10 variables
   counts as more than one call (15 as 1.5), so the roads request asks for 7. The readings
   route answers for the roads page's own places and no others (each stretch's middle, each
   camera and the summary cards' point: 180 on 8 Dec), holds each answer 40 minutes, a failure
   included, and joins a request already on its way. So the box makes at most 36 calls a day
   for each place, **6,480 a day**, whatever the traffic and whoever sends it, and there is
   room for about 97 more places. No hour can hold more than two calls for a place (360).
   Nothing runs on a clock: a hold starts when a reader asks. Forty minutes is John's call
   (18 Dec): at 15 minutes every place asked in every quarter hour was 17,280 calls, and at
   30 it was 8,640, or 11,232 as Open-Meteo may count the 13 variables the request then had.
   `/fire` asks Open-Meteo about one point from the same address, and a preview on the dev box
   shares `.dev`'s. Past the allowance the readings card says unavailable and nothing else
   fails. Before fix 5 an
   answer was held 5 minutes under the exact numbers in the address and a road click was a
   new point every time: by a simulation over the cameras' observed popularity the allowance
   ran out at about 25,000 views a day. That simulation has not been run again.
5. **Map tiles.** A map view loads 20 to 40 tiles from `tile.openstreetmap.org`. Its policy sets
   no number and blocks heavy use without notice; a blocked site draws its lines on a blank map.
6. **Not limits:** memory, but for the analytics queue (queued requests are small), and
   bandwidth (100,000 first views are about 48 GB, a small part of the plan's 2 TB a month).

**UDOT is not touched by visitors.** Only the timed jobs ask it (#524, #455): per box 80 calls
an hour (essential 36, frequent 36, infrequent 8), at most five in one minute (:05, :20, :35,
:50), against UDOT's 10 per 60 s. With no copy held, a page request asks once, joined, at most
once a minute per feed. Browsers load camera stills from UDOT directly, without the key; the
snow analysis fetches about 360 stills an hour whatever the traffic. **If both boxes use one
key**, their :05 minutes add to 10 calls, the limit itself, at any traffic. No 429 is in prod's
logs from 19 Nov to 7 Dec 2026.

**Scenarios.** `/roads` first views; CPU is the share of the one core in the peak hour and the
peak minute, with the analytics summary at its size by the busy hour (half the day's views in,
0.7 visitors a view). "Fixed" is with fixes 1 to 3 below and #533.

| Scenario | Views: day, peak hour | v2.3.0 as configured | Fixed |
|---|---|---|---|
| Today | up to 100, 20 | under 1% | |
| A storm, shared in local groups | 2,000, 400 | 6%, 12%; 100 connections | 2%, 5% |
| A Basin event: US-40 closed, county and schools share the link | 10,000, 2,500 | 45%, 90%; **over the connection cap in peak minutes** | 10%, 25% |
| Statewide news, or UDOT links it | 50,000, 10,000 | **down by midday**: the analytics summary alone wants about three cores; refusals, 504s, uploads late, memory restarts; Open-Meteo spent | 40%, full for minutes |
| Viral | 200,000, 40,000 | down in practice | needs fix 4 and a 2 vCPU plan |

**Fixes, in order of value for the effort:**

1. **nginx on prod** (root, `nginx -t` then a reload, no downtime): `listen 443 ssl http2;` as
   §4 and `.dev` already have; `worker_rlimit_nofile 8192;` at the top level and
   `worker_connections 4096;`; `keepalive_timeout 20s;`. One connection a visitor moves the cap
   past CPU. CHPC's `python-requests` uploads stay on HTTP/1.1, as they do on `.dev`.
2. **Keep the day's analytics summary in memory** and write it every 30 s, as `VisitorStore`
   already does, with the path tables capped (the rest counted as "other") and the visitor
   list replaced by the store's bounded count. The bookkeeping then costs the same at any
   hour of any day. Until it lands, if the box is pinned and the summary is over 1 MB, moving
   the file aside brings a request back to about 1 ms; the day's page counts start again, and
   `visitors_today.json` keeps the visitor counts.
3. **Hold `/api/road-weather`'s answer.** Done in v2.4.0 (#555), on both boxes since then,
   in a simpler form than proposed here: one built answer is served for 15 seconds from the
   start of its build (John's number), and requests that arrive together share one build, so
   there are four builds a minute at most. A failed build is not held. On `.dev`, 30 requests
   a second apart (8 Dec 2026) gave two builds (205 and 105 ms) and 28 held answers (a median
   of 15 ms), all as wall time.
   **Measured on `.dev`** (9 Dec 2026, v2.5.1-dev; loopback through nginx with gzip, app CPU
   from `/proc/<pid>/stat`; 8 rounds, each one build and 40 held answers): a build costs
   **95 ms** of CPU (90 to 140) and a held answer **14.4 ms** (11.8 to 15.8), 51 kB gzipped.
   Any small API request costs about 2 ms here (`/api/health` 2.2 ms), so about 12 ms of a
   held answer goes on turning the 475 kB answer into JSON and gzipping it again for each
   request. That is more than the 2 ms proposed above: a first view costs about 130 ms, not
   115, and an open tab 0.07 ms a second. **Holding the gzipped bytes too** would bring a held
   answer to about 2 ms; #555 left that call until this timing.
   **Measured on prod** (18 Dec 2026, v2.5.3 at `8e9bc83`, the same way, with CPU summed over
   the app's threads from `/proc/<pid>/task/*/schedstat`, which agreed with `/proc/<pid>/stat`):
   a build costs **131 ms** (100 to 187) and a held answer **13.9 ms** (11.6 to 17.3), 50.9 kB
   gzipped from 327 kB; as wall time 155 ms and 42 ms. The same held answer asked for without
   gzip costs **7.2 ms** and `/api/health` 2.5 ms, so about 6.7 ms of a held answer is gzip and
   about 4.7 ms is writing the 327 kB as JSON. Holding the gzipped bytes would save about 11 of
   the 14 ms; holding the JSON text alone, about 5. All 648 answers were 200, no other request
   for the route arrived during the run, and the app otherwise used 2.4 ms of CPU a second.
   **Not built** (John, 23 Dec 2026): an open tab asks this route once in five minutes, and
   11 ms of each is not worth a second copy to keep in step with the first.
4. **Serve `/public` and `/vendor` from nginx,** or give them versioned URLs and a long
   `max-age`: a first view to about 30 ms.
5. **Open-Meteo, done:** plain numbers only, and only the roads page's own places (stricter
   than the Basin box, which the middles of six stretches fall outside); a road click asks
   about the stretch's middle; every answer held 40 minutes and joined. At most 6,480 calls a
   day (item 4 above; `docs/features/ROAD-WEATHER-PAGE.md`). The fire-weather coordinate
   route, which no page called, is removed.
6. **#533, merged into `dev` for v2.4.0:** a hidden tab asks for nothing.
7. **A second tile source** (the Basin's own tiles, or a keyed provider) ready to switch to
   before an event, not during one.
8. **A UDOT key per box** at the rotation, so the boxes do not share 10 calls a minute.

**Hostile traffic: a flood or a scan, not visitors.** Bots and scanners already send about
half of what the app records (3,929 of 7,949 requests on 7 Dec, to 20:00 UTC) and put about
1,800 distinct paths into that day's summary. In place: ufw drops all but 22, 80 and 443, and
fail2ban watches SSH; Linode's network DDoS protection, free and always on, absorbs floods at
layers 3 and 4 but cannot be tuned and does not judge requests; the upload route checks the key
and the sending host before it reads a body; the engagement beacon takes 2 kB at most and is
limited per address; no route sends numbers from an address on to an outside service (the
readings route looks them up among the roads page's own places, fix 5). Missing:
- nginx has no `limit_conn` or `limit_req` and keeps the 60 s header and body timeouts: one
  address may hold every connection or send at any rate, and slow clients hold connections
  for little effort.
- Every location takes a 23 MB body; only `/api/upload/` needs one.
- The analytics summary makes each request dearer as the day fills, and a scanner's paths
  raise that cost for everyone (fix 2).
- The app listens on port 3000 on every interface, kept off the internet by ufw alone: bind it
  to 127.0.0.1.

With fix 1, give nginx per-address limits, generous because a school or county office puts
many visitors behind one address: about 100 connections, and about 30 requests a second with a
burst of 100 on `/api/`, leaving `/api/upload/` out. Set the header and body timeouts to 10 s,
and `client_max_body_size 1m` with 23M in an upload location only. A flood beyond what one core
and these limits absorb needs a CDN or WAF in front, a decision with costs of its own.
