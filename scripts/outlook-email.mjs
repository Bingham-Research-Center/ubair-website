#!/usr/bin/env node
// The outlook email, by hand: look at it, check the mail login, send one test, see the ledger.
//
//   node scripts/outlook-email.mjs --render <outlook.md> --out DIR [--site URL]
//       Write the email as DIR/<name>.html and DIR/<name>.txt, to look at, and DIR/<name>.json,
//       the whole message for another sender (brc-data-ops bin/issue-outlook). Sends nothing.
//       Needs markdown-it and nothing else from node_modules.
//   node scripts/outlook-email.mjs --verify
//       Log in to the SMTP server and out again. Sends nothing.
//   node scripts/outlook-email.mjs --send <outlook.md> --to someone@example.org
//       Send that one file to that one address. Reads neither the list nor the ledger.
//   node scripts/outlook-email.mjs --status
//       Whether this box sends, what it still needs, and what happened to each outlook.
//   node scripts/outlook-email.mjs --resend <outlook_YYYYMMDD_HHMM.md> --confirm
//       Send a published outlook to the whole list again, now. Without --confirm it only
//       says what it would do.
//
// Settings are this box's OUTLOOK_EMAIL_* in .env (server/outlookMailer.js). Run it from the
// repo root. Exit code 0 on success, 1 on any failure, 2 for a usage error.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { previewHtml, renderOutlookEmail } from '../server/outlookEmailRender.js';

/** A mailer on this box's settings. Loaded when asked for: it needs the server's packages. */
async function newMailer(options) {
    await import('dotenv/config');
    const { OutlookMailer } = await import('../server/outlookMailer.js');
    return new OutlookMailer(options);
}

// --render writes files meant to be looked at. It never writes inside a live checkout, or
// through a link that leads into one: a served folder would put a draft of the email online.
const LIVE_ROOTS = ['/srv/ubair-website/', '/var/www/ubair-website/'];
const OUTLOOKS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/api/static/outlooks');

const USAGE = `usage:
  node scripts/outlook-email.mjs --render <outlook.md> --out DIR [--site URL]
  node scripts/outlook-email.mjs --verify
  node scripts/outlook-email.mjs --send <outlook.md> --to someone@example.org
  node scripts/outlook-email.mjs --status
  node scripts/outlook-email.mjs --resend <outlook_YYYYMMDD_HHMM.md> --confirm`;

function parse(argv) {
    const flags = {};
    const withValue = new Set(['--render', '--out', '--site', '--send', '--to', '--resend']);
    const bare = new Set(['--verify', '--status', '--confirm', '--help', '-h']);
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (withValue.has(arg)) {
            if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) return null;
            flags[arg.slice(2)] = argv[i + 1];
            i += 1;
        } else if (bare.has(arg)) {
            flags[arg.replace(/^-+/, '')] = true;
        } else {
            return null;
        }
    }
    return flags;
}

/** The real path `out` leads to, following links from the first folder that exists. */
function realTarget(out) {
    let existing = path.resolve(out);
    while (!fs.existsSync(existing)) existing = path.dirname(existing);
    return `${path.join(fs.realpathSync(existing), path.relative(existing, path.resolve(out)))}/`;
}

async function render({ render: file, out, site }) {
    if (!out) return usage('--render needs --out DIR');
    const siteUrl = site ?? process.env.OUTLOOK_EMAIL_SITE_URL;
    if (!siteUrl) return usage('--render needs --site URL (or OUTLOOK_EMAIL_SITE_URL set): the links are built on it');
    const real = realTarget(out);
    if (LIVE_ROOTS.some((root) => real.startsWith(root))) {
        console.error(`Refusing: ${real} is inside a live checkout. Render somewhere that is not served.`);
        return 1;
    }
    const filename = path.basename(file);
    const message = await renderOutlookEmail({ filename, markdown: fs.readFileSync(file, 'utf8'), siteUrl });
    fs.mkdirSync(out, { recursive: true });
    const stem = path.join(out, path.basename(filename, '.md'));
    fs.writeFileSync(`${stem}.html`, previewHtml(message));
    fs.writeFileSync(`${stem}.txt`, message.text);
    const images = message.images.map(({ content, ...image }) => ({ ...image, base64: content.toString('base64') }));
    fs.writeFileSync(`${stem}.json`, `${JSON.stringify({ filename, ...message, images }, null, 2)}\n`);
    console.log(`Subject: ${message.subject}`);
    console.log(`Wrote ${stem}.html, .txt and .json`);
    return 0;
}

async function verify() {
    const mailer = await newMailer();
    await mailer.verify();
    console.log(`SMTP login accepted by ${mailer.config.smtpHost}:${mailer.config.smtpPort}. Nothing was sent.`);
    return 0;
}

async function send({ send: file, to }) {
    if (!to) return usage('--send needs --to <address>');
    const result = await (await newMailer()).sendFileTo(file, to);
    console.log(`Sent ${result.filename} to the one address given.`);
    console.log(`Subject: ${result.subject}`);
    return 0;
}

async function status() {
    const report = (await newMailer()).status(20);
    console.log(report.ready
        ? `Sending is ON: ${report.recipients} recipient(s), ${report.holdMinutes}-minute hold, links to ${report.siteUrl}`
        : `Sending is OFF: ${report.reason}${report.missing.length ? ` (${report.missing.join(', ')})` : ''}`);
    if (report.outlooks.length === 0) console.log('The ledger is empty: no outlook has been published while sending was on.');
    for (const entry of report.outlooks) {
        const detail = entry.event === 'published' ? `held until ${entry.dueAt}`
            : entry.event === 'sent' ? `to ${entry.recipients} recipient(s)`
                : entry.event === 'sending' ? 'started and never confirmed: check a mailbox before resending'
                    : [entry.reason, entry.stage, entry.detail, entry.error].filter(Boolean).join(': ');
        console.log(`  ${entry.filename}  ${entry.event}  ${entry.at}  ${detail}`);
    }
    return 0;
}

async function resend({ resend: name, confirm }) {
    const filename = path.basename(name);
    const mailer = await newMailer({ outlooksDir: OUTLOOKS_DIR });
    const { ok, reason } = mailer.canSend();
    if (!ok) {
        console.error(`This box does not send: ${reason}${mailer.config.missing.length ? ` (${mailer.config.missing.join(', ')})` : ''}`);
        return 1;
    }
    if (!confirm) {
        console.log(`Would send ${filename} to the whole list (${mailer.config.to.length} recipient(s)) now. Add --confirm to do it.`);
        return 1;
    }
    const result = await mailer.sendNow(filename, { manual: true });
    if (!result.sent) {
        console.error(`Not sent: ${result.reason}`);
        return 1;
    }
    console.log(`Sent ${filename} to ${result.recipients} recipient(s).`);
    return 0;
}

function usage(message) {
    if (message) console.error(message);
    console.error(USAGE);
    return 2;
}

async function main() {
    const flags = parse(process.argv.slice(2));
    if (!flags || flags.help || flags.h) return usage();
    const chosen = ['render', 'verify', 'send', 'status', 'resend'].filter((name) => flags[name]);
    if (chosen.length !== 1) return usage();
    return { render, verify, send, status, resend }[chosen[0]](flags);
}

main().then(
    (code) => { process.exitCode = code; },
    (error) => {
        // An SMTP error can quote an address; this is a terminal, but keep the habit.
        console.error(`Failed: ${String(error.message).replace(/[^\s@<>,;:"'()]+@[^\s@<>,;:"'()]+/g, '<address>')}`);
        process.exitCode = 1;
    }
);
