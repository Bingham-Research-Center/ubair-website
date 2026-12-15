#!/usr/bin/env node
/**
 * Outlook authoring helper: draft, check, and name an ozone outlook ready to send.
 *
 *   node scripts/new-outlook.cjs [YYYYMMDD] [HHMM] [--out DIR] [--interim]
 *                                                                Write a draft (now, by default);
 *                                                                --interim titles it an Interim Update
 *   node scripts/new-outlook.cjs --validate <file>               Check a draft_… or outlook_YYYYMMDD_HHMM.md file
 *   node scripts/new-outlook.cjs --publish  <draft>              Check it, name it, print the push command
 *
 * The template and the checks are public/js/outlookTemplate.js, the same module the upload
 * route runs, so what passes here passes there. Dates and times are Mountain time whatever
 * clock this machine keeps. Nothing here makes an outlook live: it goes to both sites through
 * the upload route (docs/SOP-outlook-upload.md). Exit code 0 on success, 1 on any failure.
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

// The directory the site serves. A draft written or renamed here would be public, and would
// reach this one box only: the script refuses to publish from it.
const LIVE_OUTLOOKS_DIR = path.join(__dirname, '..', 'public', 'api', 'static', 'outlooks');

const USAGE = `Outlook helper: draft, check, and name an ozone outlook ready to send.

  node scripts/new-outlook.cjs [YYYYMMDD] [HHMM] [--out DIR] [--interim]
                                                               Write a draft (now, Mountain time, by default).
                                                               --interim: an Interim Update, website only, never emailed
  node scripts/new-outlook.cjs --validate <file>               Check a draft_… or outlook_YYYYMMDD_HHMM.md file
  node scripts/new-outlook.cjs --publish  <draft>              Check it, name it, print the push command
`;

const loadTemplate = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'outlookTemplate.js')).href);

function fail(message) {
    console.error(`✗ ${message}`);
    return 1;
}

// A path as it can be pasted into a shell: quoted when it holds a space or anything else a
// shell would read, so a printed command names the same file.
function shellQuote(text) {
    return /^[A-Za-z0-9_@%+=:,./~-]+$/.test(text) ? text : `'${text.replace(/'/g, `'\\''`)}'`;
}

function sameDirectory(a, b) {
    try {
        return fs.realpathSync(a) === fs.realpathSync(b);
    } catch {
        return false;
    }
}

// ── draft ────────────────────────────────────────────────────────────

async function draft(args) {
    const { OUTLOOK_KINDS, buildOutlookDraft, draftFilename, mountainNowParts } = await loadTemplate();

    let outDir = process.cwd();
    let kind = 'official';
    const positional = [];
    for (let i = 0; i < args.length; i += 1) {
        if (args[i] === '--interim') {
            kind = 'interim';
        } else if (args[i] === '--out') {
            outDir = args[i + 1];
            i += 1;
        } else {
            positional.push(args[i]);
        }
    }
    if (!outDir) return fail('--out needs a directory');
    const [dateStamp, timeStamp] = positional;
    if (positional.length > 2 || (dateStamp && !/^\d{8}$/.test(dateStamp)) || (timeStamp && !/^\d{4}$/.test(timeStamp))) {
        return fail('Expected [YYYYMMDD] [HHMM], in Mountain time');
    }

    const parts = mountainNowParts();
    if (dateStamp) {
        parts.year = Number(dateStamp.slice(0, 4));
        parts.month = Number(dateStamp.slice(4, 6));
        parts.day = Number(dateStamp.slice(6, 8));
    }
    if (timeStamp) {
        parts.hour = Number(timeStamp.slice(0, 2));
        parts.minute = Number(timeStamp.slice(2, 4));
    }

    let body;
    try {
        body = buildOutlookDraft(parts, { kind });
    } catch {
        return fail(`${[dateStamp, timeStamp].filter(Boolean).join(' ')} is not a real date and time`);
    }

    if (sameDirectory(outDir, LIVE_OUTLOOKS_DIR)) {
        return fail('That is the directory the site serves, where a draft would be public. Choose another --out.');
    }
    fs.mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, draftFilename(parts));
    if (fs.existsSync(outFile)) return fail(`${outFile} already exists`);
    fs.writeFileSync(outFile, body);
    console.log(`✓ Created ${outFile} (${OUTLOOK_KINDS[kind]})`);
    console.log(`  Fill in every [PLACEHOLDER], then: node scripts/new-outlook.cjs --publish ${shellQuote(outFile)}`);
    return 0;
}

// ── validate ─────────────────────────────────────────────────────────

// A draft is checked under the name it will be issued with, so a filename and an "Issued:"
// line that disagree are caught before the outlook is sent. Any other file is checked under
// its own name, as the upload route would check it: "notes.md" fails here because it would
// be refused there.
function issuedName(file) {
    return path.basename(file).replace(/^draft_/, 'outlook_');
}

async function check(file) {
    if (!fs.existsSync(file)) {
        console.error(`✗ File not found: ${file}`);
        return false;
    }
    const { OUTLOOK_KINDS, outlookKind, validateOutlook } = await loadTemplate();
    const markdown = fs.readFileSync(file, 'utf8');
    const result = validateOutlook(markdown, { filename: issuedName(file), now: Date.now() });
    const kind = outlookKind(markdown);
    console.log(`  ${OUTLOOK_KINDS[kind]}: ${kind === 'interim' ? 'website only, never emailed' : 'emailed when the outlook mailer is on'}`);
    for (const warning of result.warnings) console.log(`  ⚠ ${warning}`);
    for (const error of result.errors) console.log(`  ✗ ${error}`);
    console.log(result.ok
        ? `✓ ${path.basename(file)}: valid`
        : `\n✗ ${path.basename(file)}: ${result.errors.length} error(s)`);
    return result.ok;
}

async function validate(file) {
    if (!file) return fail('--validate needs a file');
    return (await check(file)) ? 0 : 1;
}

// ── publish ──────────────────────────────────────────────────────────

async function publish(file) {
    if (!file) return fail('--publish needs a draft file');
    const base = path.basename(file);
    if (!/^draft_\d{8}_\d{4}\.md$/.test(base)) {
        return fail(`Expected a draft_YYYYMMDD_HHMM.md file, got: ${base}`);
    }
    const dir = path.dirname(path.resolve(file));
    if (sameDirectory(dir, LIVE_OUTLOOKS_DIR)) {
        return fail('This is the directory the site serves. Renaming a draft here would publish it on this '
            + 'box only. Move the draft elsewhere and send it through the upload route (docs/SOP-outlook-upload.md).');
    }

    if (!(await check(file))) return fail('Fix the errors before publishing.');

    const ready = path.join(dir, issuedName(file));
    if (fs.existsSync(ready)) return fail(`${ready} already exists. Remove it first if you mean to replace it.`);
    fs.renameSync(file, ready);

    console.log(`✓ Ready: ${ready}`);
    console.log(`
Send it to both sites from CHPC (brc-tools, with DATA_UPLOAD_API_KEY and BASINWX_API_URLS set):

  python -m brc_tools.download.push_outlook ${shellQuote(ready)}

Each site checks it again, refuses it with the reasons if anything is wrong, and lists it at
once at /forecast_outlooks. To correct it, edit the file and push the same name again.`);
    return 0;
}

// ── CLI ──────────────────────────────────────────────────────────────

async function main(args) {
    if (args[0] === '--help' || args[0] === '-h') {
        console.log(USAGE);
        return 0;
    }
    if (args[0] === '--validate') return validate(args[1]);
    if (args[0] === '--publish') return publish(args[1]);
    return draft(args);
}

main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (error) => { process.exitCode = fail(error.message); }
);
