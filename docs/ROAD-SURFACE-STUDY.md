# Road-surface labeling study

The study has two data boundaries:

1. `road-weather-ml-algorithm` keeps the source archive and the private 10,000-image review.
2. BasinWx receives only a sanitized 500-image bundle with opaque IDs and stores anonymous votes.

Do not activate a production study until UDOT image-publication requirements and the
institutional human-subjects determination, consent text, retention period, and attribution
have been approved.

## Runtime requirements

- Node.js 22.13 or newer (`node:sqlite` is used for the single-process pm2 deployment).
- A persistent directory outside the Git checkout, owned by `deploy` with mode `0700`.
- `ROAD_STUDY_SESSION_SECRET`, `ROAD_STUDY_PROFESSIONAL_CODE`,
  `ROAD_STUDY_CONSENT_VERSION`, `ROAD_STUDY_CONSENT_TEXT`,
  `ROAD_STUDY_RETENTION_TEXT`, `ROAD_STUDY_ATTRIBUTION_TEXT`, and
  `ROAD_STUDY_DATA_DIR` configured in `.env`. Production disables the study API
  when the consent version is pending, any approved text is absent, either secret
  is shorter than 32 characters, or the data directory is not absolute.

The production database and images must not live under `public/`. The default local path is
`data/road-study`; production should use `/srv/basinwx-data/road-study`.

## Build the private queue and bundle

In `road-weather-ml-algorithm`:

```bash
python scripts/build_udot_pilot_manifest.py \
  --catalog data/processed/udot_basin/catalog.sqlite \
  --output-dir data/processed/udot_basin/pilot_representative \
  --target-size 100000 --review-size 10000 \
  --sampling proportional --review-sampling representative

REVIEW_BUNDLE_DIR=/absolute/path/on/laptop/udot-review-10k

python scripts/review_udot_pilot.py stage \
  --queue data/processed/udot_basin/pilot_representative/label_queue.csv \
  --image-root /Volumes/Elements/UDOTImages \
  --output-dir "$REVIEW_BUNDLE_DIR"

python scripts/review_udot_pilot.py verify \
  --bundle "$REVIEW_BUNDLE_DIR"

python scripts/review_udot_pilot.py serve \
  --bundle "$REVIEW_BUNDLE_DIR" \
  --reviewer '<initials>'

python scripts/review_udot_pilot.py export \
  --bundle "$REVIEW_BUNDLE_DIR"

python scripts/build_udot_study.py build \
  --reviewed "$REVIEW_BUNDLE_DIR/reviewed_labels.csv" \
  --image-root "$REVIEW_BUNDLE_DIR/images" \
  --output-dir data/processed/udot_basin/studies/round-1 \
  --study-id round-1 --target-size 500
```

The portable review bundle contains the selected 10,000 original image bytes,
the queue, checksums, and the local annotation database. Staging is resumable;
verification works after the archive drive is disconnected. Stop the review UI
before copying this private bundle to another institution-approved backup
location. It is a recovery copy of the selected review set, not the full archive.

The publishable bundle directory contains only resized JPEGs, `manifest.json`,
and checksums. A sibling `round-1-private-mapping.csv` stays in the ML data
directory and must not be transferred to BasinWx. The web API never returns the
owner label, difficulty flag, source path, camera ID, or timestamp.

## RWIS ground truth

`GET /api/road-weather/rwis-camera-pairs` lists the cameras UDOT mounts on an RWIS
mast, which are the only camera/station pairs tight enough to treat a sensor reading
as ground truth for what a camera is looking at. Optional `?region=floor|basin|approach`.

As of 2026-08-11 all 12 Uinta Basin stations have one, including all 5 on the basin
floor, with a maximum camera-to-mast offset of 0.08 mi. Pairing is resolved live from
the UDOT feeds rather than hardcoded, because UDOT renumbers cameras.

Do not pair on nearest-station-within-N-miles. In this basin a camera can sit two miles
from a sensor and a thousand feet above it, on the far side of a winter inversion. The
US-191 cameras near Windy Point are the worked example: 1.6 to 2.5 mi away and 950 to
1100 ft higher.

This endpoint is an input to the pipeline in `road-weather-ml-algorithm`, where
`round-1-private-mapping.csv` still holds camera ID and timestamp and the RWIS join
belongs. It must not be wired into the BasinWx study schema, which is de-identified on
purpose (see the paragraph above and `server/roadStudyStore.js`).

## Rehearse and activate

Use synthetic fixtures on `basinwx.dev`; do not collect real participant responses there.
Copy an approved bundle to a temporary server location, then:

```bash
npm run study:admin -- import \
  --bundle /srv/imports/road-study/round-1 \
  --data-dir /srv/basinwx-data/road-study

npm run study:admin -- activate \
  --study-id round-1 \
  --approvals-confirmed \
  --data-dir /srv/basinwx-data/road-study
```

Activation closes any previously active study. Public entry is `/road-snow-study`.
The main Roads page intentionally does not advertise this route; add a public link
only after the launch approvals are complete and the production study is active.
Professional invitations use a URL fragment, which is not sent to web logs or referrers:

```text
https://www.basinwx.com/road-snow-study#professional=<ROAD_STUDY_PROFESSIONAL_CODE>
```

Generate the professional code with `openssl rand -hex 24` so it is URL-safe.

## Export, analyze, and back up

```bash
npm run study:admin -- export \
  --study-id round-1 \
  --output /srv/exports/round-1-votes.csv

npm run study:admin -- backup \
  --output /srv/backups/road-study-$(date +%Y%m%d).sqlite
```

Transfer the vote CSV back to `road-weather-ml-algorithm` and analyze it:

```bash
python scripts/build_udot_study.py analyze \
  --manifest data/processed/udot_basin/studies/round-1/manifest.json \
  --votes round-1-votes.csv \
  --output-dir data/processed/udot_basin/studies/round-1-analysis
```

Schedule daily backups while a study is active and test restore on the rehearsal host. Exports
contain random participant UUIDs but no names, emails, raw IP addresses, or source image paths.
Treat them as research data under the approved retention policy.

When the public target has been reached, stop new sessions while allowing already assigned
participants to finish:

```bash
npm run study:admin -- close \
  --study-id round-1 \
  --data-dir /srv/basinwx-data/road-study
```

To restore, stop the BasinWx pm2 app, move the current
`road-study.sqlite` plus any `-wal`/`-shm` files into a dated quarantine
directory, copy the selected backup to `ROAD_STUDY_DATA_DIR/road-study.sqlite`,
set ownership to `deploy` and mode `0600`, then restart the app. Verify
`GET /api/road-study/config` and export the study before reopening traffic.
