import fs from 'fs';
import os from 'os';
import path from 'path';
import nodemailer from 'nodemailer';
import request from 'supertest';
import app from '../server.js';
import {
    DEFAULT_HOLD_MINUTES,
    OutlookMailer,
    _resetOutlookMailerForTests,
    outlookEmailConfig,
} from '../outlookMailer.js';
import { startRuntimeBackgroundJobs } from '../startup/backgroundJobs.js';

// The outlook mailer (server/outlookMailer.js): each outlook goes to the list once, after a
// hold, and never by accident. Nothing here reaches a mail server: the transport is
// nodemailer's jsonTransport, which builds the message and hands it back, and the clock is the
// test's own.

const LIST = ['first.reader@example.org', 'second.reader@example.org'];
const SECRET = 'app-password-never-logged';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// 1.05pm Mountain time on 6 March 2026, five minutes after the outlook below was issued.
const START = Date.parse('2026-03-06T20:05:00Z');
const FILE = 'outlook_20260306_1300.md';
const OLDER = 'outlook_20260305_0900.md';

const outlook = (risk = 'NO') => `## Uintah Basin Winter Ozone: **Official Outlook**
Issued: 1.00pm Mountain Time, 6 March 2026

### Day 1–5 (Fri 6 Mar -- Tue 10 Mar):
${risk} RISK OF ELEVATED OZONE

HIGH CONFIDENCE

Snow is thin.

### Day 6–10 (Wed 11 Mar -- Sun 15 Mar):
NO RISK OF ELEVATED OZONE

HIGH CONFIDENCE

### Day 11–15 (Mon 16 Mar -- Fri 20 Mar):
NO RISK OF ELEVATED OZONE

MEDIUM CONFIDENCE
`;

describe('OutlookMailer', () => {
    let root;
    let outlooksDir;
    let stateDir;
    let clock;
    let sent;
    let logged;

    const baseEnv = () => ({
        OUTLOOK_EMAIL_ENABLED: 'true',
        OUTLOOK_EMAIL_SMTP_HOST: 'smtp.example.org',
        OUTLOOK_EMAIL_SMTP_USER: 'sender@example.org',
        OUTLOOK_EMAIL_SMTP_PASS: SECRET,
        OUTLOOK_EMAIL_FROM: 'BasinWx outlook <sender@example.org>',
        OUTLOOK_EMAIL_TO: LIST.join(', '),
        OUTLOOK_EMAIL_SITE_URL: 'https://www.basinwx.dev',
        OUTLOOK_EMAIL_STATE_DIR: stateDir,
    });

    // A transport that sends nowhere: jsonTransport returns the finished message as JSON.
    const transport = ({ fail } = {}) => async () => {
        const json = nodemailer.createTransport({ jsonTransport: true });
        return {
            verify: async () => true,
            sendMail: async (message) => {
                if (fail) throw new Error(fail);
                const info = await json.sendMail(message);
                sent.push(JSON.parse(info.message));
                return info;
            },
        };
    };

    const make = (env = {}, options = {}) => new OutlookMailer({
        env: { ...baseEnv(), ...env },
        now: () => clock,
        createTransport: transport(),
        outlooksDir,
        log: { log: (line) => logged.push(line), error: (line) => logged.push(line) },
        ...options,
    });

    const write = (name, text = outlook()) => fs.writeFileSync(path.join(outlooksDir, name), text);
    const publish = (mailer, name = FILE, isNew = true) => mailer.notePublished({ filename: name, isNew, dir: outlooksDir });
    const ledgerText = () => {
        try {
            return fs.readFileSync(path.join(stateDir, 'ledger.jsonl'), 'utf8');
        } catch {
            return '';
        }
    };
    const ledgerEvents = () => ledgerText().split('\n').filter(Boolean).map((line) => JSON.parse(line).event);

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'outlook-mailer-'));
        outlooksDir = path.join(root, 'outlooks');
        stateDir = path.join(root, 'state');
        fs.mkdirSync(outlooksDir);
        clock = START;
        sent = [];
        logged = [];
        write(FILE);
    });

    afterEach(() => {
        fs.rmSync(root, { recursive: true, force: true });
    });

    describe('when it does not send', () => {
        test('switched off: a published outlook is not noted, and nothing is written', async () => {
            const mailer = make({ OUTLOOK_EMAIL_ENABLED: 'false' });
            expect(mailer.canSend()).toEqual({ ok: false, reason: 'disabled' });
            expect(publish(mailer)).toEqual({ noted: false, reason: 'disabled' });
            clock += HOUR;
            expect(await mailer.sweep()).toEqual([]);
            expect(mailer.start()).toBe(false);
            expect(sent).toEqual([]);
            expect(fs.existsSync(stateDir)).toBe(false);
        });

        test('off is the default: a box with no settings at all sends nothing', () => {
            const mailer = new OutlookMailer({ env: {}, now: () => clock, createTransport: transport(), outlooksDir });
            expect(mailer.canSend()).toEqual({ ok: false, reason: 'disabled' });
            // Switched off and unconfigured is in order, so nothing is reported missing.
            expect(mailer.status()).toMatchObject({ enabled: false, ready: false, reason: 'disabled', missing: [], recipients: 0 });
        });

        test('a preview never sends, though it carries a copy of the box\'s settings', async () => {
            const mailer = make({ PREVIEW_MODE: 'true' });
            expect(mailer.canSend()).toEqual({ ok: false, reason: 'preview_mode' });
            expect(publish(mailer)).toEqual({ noted: false, reason: 'preview_mode' });
            expect(await mailer.sendNow(FILE)).toEqual({ filename: FILE, sent: false, reason: 'preview_mode' });
            expect(mailer.start()).toBe(false);
            expect(sent).toEqual([]);
            expect(ledgerText()).toBe('');
        });

        test('switched on but half configured: it names the settings, never their values', () => {
            const mailer = make({ OUTLOOK_EMAIL_SMTP_PASS: '', OUTLOOK_EMAIL_SITE_URL: 'basinwx.dev', OUTLOOK_EMAIL_TO: '' });
            expect(mailer.canSend()).toEqual({ ok: false, reason: 'not_configured' });
            expect(mailer.status().missing).toEqual(['OUTLOOK_EMAIL_SMTP_PASS', 'OUTLOOK_EMAIL_SITE_URL', 'OUTLOOK_EMAIL_TO']);
            expect(publish(mailer)).toEqual({ noted: false, reason: 'not_configured' });
            expect(mailer.start()).toBe(false);
            expect(logged.join('\n')).toContain('switched on but not sending: not_configured (OUTLOOK_EMAIL_SMTP_PASS');
        });

        test('a list entry that is not an address stops the send, and is not echoed', () => {
            const mailer = make({ OUTLOOK_EMAIL_TO: `${LIST[0]}, not-an-address` });
            expect(mailer.canSend().reason).toBe('not_configured');
            expect(mailer.status().missing).toEqual(['OUTLOOK_EMAIL_TO (an entry is not an address)']);
            expect(JSON.stringify(mailer.status())).not.toContain('not-an-address');
        });
    });

    describe('the hold', () => {
        test('an outlook is sent once, ten minutes after it is published', async () => {
            const mailer = make();
            const noted = publish(mailer);
            expect(noted).toEqual({ noted: true, reason: null, dueAt: new Date(START + DEFAULT_HOLD_MINUTES * MINUTE).toISOString() });

            clock += 9 * MINUTE;
            expect(await mailer.sweep()).toEqual([]);
            expect(sent).toEqual([]);

            clock += 1 * MINUTE;
            expect(await mailer.sweep()).toEqual([{ filename: FILE, sent: true, reason: null, recipients: 2 }]);
            expect(sent).toHaveLength(1);
            expect(ledgerEvents()).toEqual(['published', 'sending', 'sent']);

            // Later sweeps find nothing to do.
            clock += HOUR;
            expect(await mailer.sweep()).toEqual([]);
            expect(sent).toHaveLength(1);
        });

        test('the message: list in BCC, sender as the visible recipient, both parts, links to this box', async () => {
            const mailer = make({ OUTLOOK_EMAIL_SUBJECT_PREFIX: '[TEST]', OUTLOOK_EMAIL_REPLY_TO: 'forecasters@example.org' });
            publish(mailer);
            clock += 10 * MINUTE;
            await mailer.sweep();
            const [message] = sent;
            expect(message.subject).toBe('[TEST] BasinWx ozone outlook, 6 Mar 2026: No risk days 1–5');
            expect(message.from).toEqual({ address: 'sender@example.org', name: 'BasinWx outlook' });
            expect(message.to).toEqual([{ address: 'sender@example.org', name: 'BasinWx outlook' }]);
            expect(message.bcc.map((entry) => entry.address)).toEqual(LIST);
            expect(message.cc).toBeUndefined();
            expect(message.replyTo).toEqual([{ address: 'forecasters@example.org', name: '' }]);
            expect(message.html).toContain('https://www.basinwx.dev/forecast_outlooks?file=outlook_20260306_1300.md');
            expect(message.text).toContain('NO RISK OF ELEVATED OZONE');
            expect(message.attachments).toEqual([]);   // this outlook has no picture
            expect(message.headers).toMatchObject({ 'Auto-Submitted': 'auto-generated' });
        });

        test('the hold length is the box\'s own setting, and zero means the next sweep', async () => {
            expect(outlookEmailConfig({ OUTLOOK_EMAIL_HOLD_MINUTES: '2' }).holdMinutes).toBe(2);
            expect(outlookEmailConfig({ OUTLOOK_EMAIL_HOLD_MINUTES: 'soon' }).holdMinutes).toBe(DEFAULT_HOLD_MINUTES);
            expect(outlookEmailConfig({ OUTLOOK_EMAIL_HOLD_MINUTES: '-5' }).holdMinutes).toBe(DEFAULT_HOLD_MINUTES);
            const mailer = make({ OUTLOOK_EMAIL_HOLD_MINUTES: '0' });
            publish(mailer);
            await mailer.sweep();
            expect(sent).toHaveLength(1);
        });

        test('pushing the same name again inside the hold sends the corrected text, once', async () => {
            const mailer = make();
            publish(mailer);
            clock += 4 * MINUTE;
            write(FILE, outlook('LOW'));
            expect(publish(mailer, FILE, false)).toEqual({ noted: false, reason: 'already_pending' });
            // The hold is not restarted by the correction.
            clock += 6 * MINUTE;
            await mailer.sweep();
            expect(sent).toHaveLength(1);
            expect(sent[0].subject).toBe('BasinWx ozone outlook, 6 Mar 2026: Low risk days 1–5');
            expect(ledgerEvents()).toEqual(['published', 'sending', 'sent']);
        });

        test('a restart inside the hold loses nothing: the next process sends it when it is due', async () => {
            publish(make());
            // A new process: a new mailer over the same ledger.
            const restarted = make();
            clock += 5 * MINUTE;
            expect(await restarted.sweep()).toEqual([]);
            clock += 5 * MINUTE;
            await restarted.sweep();
            expect(sent).toHaveLength(1);
            expect(ledgerEvents()).toEqual(['published', 'sending', 'sent']);
        });

        test('an outlook whose hold ran out while the app was down goes at the first sweep', async () => {
            publish(make());
            clock += 3 * HOUR;
            await make().sweep();
            expect(sent).toHaveLength(1);
        });
    });

    describe('what is not sent, and why', () => {
        const due = async (mailer) => {
            clock += DEFAULT_HOLD_MINUTES * MINUTE;
            return mailer.sweep();
        };

        test('a re-send of an outlook that has gone out is ignored', async () => {
            const mailer = make();
            publish(mailer);
            await due(mailer);
            expect(publish(mailer, FILE, false)).toEqual({ noted: false, reason: 'already_handled' });
            // Even if the file was deleted and pushed afresh.
            expect(publish(mailer, FILE, true)).toEqual({ noted: false, reason: 'already_handled' });
            await due(mailer);
            expect(sent).toHaveLength(1);
        });

        test('switching it on never mails what was already published', async () => {
            write(OLDER);
            const mailer = make();
            // A re-send of a file the ledger has never seen: it was published before the switch.
            expect(publish(mailer, OLDER, false)).toEqual({ noted: false, reason: 'resend_of_earlier_outlook' });
            expect(publish(mailer, FILE, false)).toEqual({ noted: false, reason: 'resend_of_earlier_outlook' });
            await due(mailer);
            expect(sent).toEqual([]);
            expect(ledgerText()).toBe('');
        });

        test('withdrawn: an outlook deleted inside the hold is not sent', async () => {
            const mailer = make();
            publish(mailer);
            fs.rmSync(path.join(outlooksDir, FILE));
            expect(await due(mailer)).toEqual([{ filename: FILE, sent: false, reason: 'withdrawn' }]);
            expect(sent).toEqual([]);
            expect(ledgerEvents()).toEqual(['published', 'skipped']);

            // Published afresh, it is a new outlook with a new hold.
            write(FILE, outlook('LOW'));
            expect(publish(mailer).noted).toBe(true);
            await due(mailer);
            expect(sent).toHaveLength(1);
            expect(sent[0].subject).toContain('Low risk days 1–5');
        });

        test('superseded: when a newer outlook lands inside the hold, only the newer one is sent', async () => {
            write(OLDER);
            clock = Date.parse('2026-03-05T16:05:00Z'); // 9.05am on 5 March
            const mailer = make({ OUTLOOK_EMAIL_HOLD_MINUTES: String(30 * 60) }); // a long hold, to overlap
            publish(mailer, OLDER);
            clock = START;
            publish(mailer, FILE);
            clock += 31 * HOUR;
            const results = await mailer.sweep();
            expect(results).toEqual([
                { filename: OLDER, sent: false, reason: 'superseded' },
                // And by then the newer one is more than a day old, with so long a hold.
                { filename: FILE, sent: false, reason: 'too_old' },
            ]);
            expect(sent).toEqual([]);
        });

        test('superseded, at the usual hold: the wrongly stamped first try is skipped and the right one goes', async () => {
            const mailer = make();
            write(OLDER);
            publish(mailer, OLDER);
            clock += 2 * MINUTE;
            publish(mailer, FILE);
            clock += 8 * MINUTE;
            expect(await mailer.sweep()).toEqual([{ filename: OLDER, sent: false, reason: 'superseded' }]);
            clock += 2 * MINUTE;
            expect(await mailer.sweep()).toEqual([{ filename: FILE, sent: true, reason: null, recipients: 2 }]);
            expect(sent).toHaveLength(1);
        });

        test('too old: an outlook issued more than a day ago is not news', async () => {
            write(OLDER);
            clock = Date.parse('2026-03-06T17:00:00Z'); // 25 hours after OLDER was issued
            fs.rmSync(path.join(outlooksDir, FILE));
            const mailer = make();
            publish(mailer, OLDER);
            expect(await due(mailer)).toEqual([{ filename: OLDER, sent: false, reason: 'too_old' }]);
            expect(sent).toEqual([]);
        });

        test('invalid: an outlook that no longer passes its check at send time is not sent', async () => {
            const mailer = make();
            publish(mailer);
            write(FILE, '## Uintah Basin Winter Ozone\n\nAll quiet.\n');
            expect(await due(mailer)).toEqual([{ filename: FILE, sent: false, reason: 'invalid' }]);
            expect(sent).toEqual([]);
            expect(JSON.parse(ledgerText().trim().split('\n').pop())).toMatchObject({ event: 'skipped', reason: 'invalid', detail: expect.stringContaining('Missing or malformed "Issued:" line') });
        });

        test('interim: an Interim Update is for the website only, however it arrives', async () => {
            const interim = outlook().replace('Official Outlook', 'Interim Update');
            write(FILE, interim);
            const mailer = make();
            expect(publish(mailer)).toEqual({ noted: false, reason: 'interim' });
            expect(ledgerText()).toBe('');

            // Official when it was published, interim by the time the hold ends.
            write(FILE, outlook());
            expect(publish(mailer).noted).toBe(true);
            write(FILE, interim);
            expect(await due(mailer)).toEqual([{ filename: FILE, sent: false, reason: 'interim' }]);

            // Nor by hand, to the list or to one address.
            expect((await mailer.sendNow(FILE)).reason).toBe('interim');
            await expect(mailer.sendFileTo(path.join(outlooksDir, FILE), 'someone@example.org')).rejects.toThrow('Interim Update');
            expect(sent).toEqual([]);
        });

        test('the check is the caller\'s to supply, and is given the filename', async () => {
            const seen = [];
            const mailer = make({}, { validate: (markdown, options) => { seen.push(options); return { ok: false, errors: ['Unfilled placeholder: [SUMMARY]'] }; } });
            publish(mailer);
            await due(mailer);
            expect(seen).toEqual([{ filename: FILE }]);
            expect(ledgerText()).toContain('"detail":"Unfilled placeholder: [SUMMARY]"');
        });

        test('a file that is not an outlook is never noted', () => {
            const mailer = make();
            for (const name of ['draft_20260306_1300.md', 'UB_01_UStateLeft_Gray.png', 'outlooks_list.json', undefined]) {
                expect(mailer.notePublished({ filename: name, isNew: true, dir: outlooksDir })).toEqual({ noted: false, reason: 'not_an_outlook' });
            }
            expect(ledgerText()).toBe('');
        });
    });

    describe('at most once', () => {
        test('"sending" is written before the SMTP conversation', async () => {
            let ledgerAtSend = null;
            const mailer = make({}, {
                createTransport: async () => ({
                    sendMail: async () => { ledgerAtSend = ledgerEvents(); return { messageId: '<1@example.org>' }; },
                }),
            });
            publish(mailer);
            clock += 10 * MINUTE;
            await mailer.sweep();
            expect(ledgerAtSend).toEqual(['published', 'sending']);
        });

        test('a send that was started and never confirmed is not retried', async () => {
            // The process died between "sending" and "sent": the list may or may not have it.
            const dying = make({}, { createTransport: async () => ({ sendMail: () => new Promise(() => {}) }) });
            publish(dying);
            clock += 10 * MINUTE;
            void dying.sweep();
            await new Promise((resolve) => setTimeout(resolve, 50));
            expect(ledgerEvents()).toEqual(['published', 'sending']);

            const restarted = make();
            clock += HOUR;
            expect(await restarted.sweep()).toEqual([]);
            expect(await restarted.sweep()).toEqual([]);
            expect(sent).toEqual([]);
            expect(restarted.status().outlooks[0]).toMatchObject({ filename: FILE, event: 'sending', recipients: 2 });
        });

        test('a refused send is recorded, with any address taken out, and is not retried', async () => {
            const mailer = make({}, { createTransport: transport({ fail: `550 5.1.1 <${LIST[0]}> user unknown` }) });
            publish(mailer);
            clock += 10 * MINUTE;
            expect(await mailer.sweep()).toEqual([{ filename: FILE, sent: false, reason: 'failed_smtp' }]);
            clock += HOUR;
            expect(await mailer.sweep()).toEqual([]);
            expect(ledgerEvents()).toEqual(['published', 'sending', 'failed']);
            expect(ledgerText()).toContain('"error":"550 5.1.1 <<address>> user unknown"');
            expect(logged.join('\n')).not.toContain(LIST[0]);
        });

        test('an email that cannot be built is recorded before anything is sent', async () => {
            const mailer = make({}, { render: async () => { throw new Error('token --risk-high-ink is not defined'); } });
            publish(mailer);
            clock += 10 * MINUTE;
            expect(await mailer.sweep()).toEqual([{ filename: FILE, sent: false, reason: 'failed_render' }]);
            expect(ledgerEvents()).toEqual(['published', 'failed']);
            expect(sent).toEqual([]);
        });

        test('two sweeps at the same moment send one email', async () => {
            const mailer = make();
            publish(mailer);
            clock += 10 * MINUTE;
            await Promise.all([mailer.sweep(), mailer.sweep(), mailer.sweep()]);
            expect(sent).toHaveLength(1);
        });

        test('a torn line in the ledger does not lose the entries around it', async () => {
            const mailer = make();
            publish(mailer);
            clock += 10 * MINUTE;
            await mailer.sweep();
            fs.appendFileSync(path.join(stateDir, 'ledger.jsonl'), '{"at":"2026-03-06T20:');
            clock += HOUR;
            expect(await make().sweep()).toEqual([]);
            expect(sent).toHaveLength(1);
        });
    });

    describe('by hand', () => {
        test('a resend goes to the whole list again, now, and is recorded as asked for', async () => {
            const mailer = make();
            publish(mailer);
            clock += 10 * MINUTE;
            await mailer.sweep();
            clock += 3 * 24 * HOUR; // days later: the sweep's own limits do not apply
            write('outlook_20260308_0900.md');
            expect(await mailer.sendNow(FILE)).toEqual({ filename: FILE, sent: true, reason: null, recipients: 2 });
            expect(sent).toHaveLength(2);
            expect(ledgerEvents()).toEqual(['published', 'sending', 'sent', 'resend_requested', 'sending', 'sent']);
        });

        test('a resend still needs the file, and a valid outlook', async () => {
            const mailer = make();
            expect(await mailer.sendNow('outlook_20260101_0900.md')).toEqual({ filename: 'outlook_20260101_0900.md', sent: false, reason: 'withdrawn' });
            expect(await mailer.sendNow('notes.md')).toEqual({ filename: 'notes.md', sent: false, reason: 'not_an_outlook' });
            write(FILE, 'nothing here');
            expect(await mailer.sendNow(FILE)).toEqual({ filename: FILE, sent: false, reason: 'invalid' });
            expect(sent).toEqual([]);
        });

        test('a test send goes to the one address given: no list, no ledger, no switch', async () => {
            const mailer = make({ OUTLOOK_EMAIL_ENABLED: 'false', OUTLOOK_EMAIL_TO: '' });
            const result = await mailer.sendFileTo(path.join(outlooksDir, FILE), 'me@example.org');
            expect(result).toMatchObject({ filename: FILE, subject: 'BasinWx ozone outlook, 6 Mar 2026: No risk days 1–5' });
            expect(sent).toHaveLength(1);
            expect(sent[0].to.map((entry) => entry.address)).toEqual(['me@example.org']);
            expect(sent[0].bcc).toBeUndefined();
            expect(ledgerText()).toBe('');
            await expect(mailer.sendFileTo(path.join(outlooksDir, FILE), 'me@example.org, you@example.org')).rejects.toThrow('one email address');
        });

        test('the picture at the foot goes inside the message', async () => {
            write(FILE, `${outlook()}\n![Bingham Research Center](/api/static/outlooks/UB_01_UStateLeft_Gray.png)\n`);
            await make().sendFileTo(path.join(outlooksDir, FILE), 'someone@example.org');
            expect(sent[0].attachments).toEqual([expect.objectContaining({
                cid: 'UB_01_UStateLeft_Gray.png@basinwx', contentType: 'image/png', contentDisposition: 'inline',
            })]);
            expect(sent[0].html).toContain('src="cid:UB_01_UStateLeft_Gray.png@basinwx"');
        });

        test('a test send and a login check say what is not configured', async () => {
            const mailer = make({ OUTLOOK_EMAIL_SMTP_HOST: '', OUTLOOK_EMAIL_SMTP_PASS: '' });
            await expect(mailer.verify()).rejects.toThrow('not configured: OUTLOOK_EMAIL_SMTP_HOST, OUTLOOK_EMAIL_SMTP_PASS');
            await expect(mailer.sendFileTo(path.join(outlooksDir, FILE), 'me@example.org')).rejects.toThrow('not configured');
            await expect(make().verify()).resolves.toBe(true);
            expect(sent).toEqual([]);
        });
    });

    describe('what it keeps and shows', () => {
        test('counts, never addresses or the password: ledger, log lines and status', async () => {
            const mailer = make();
            publish(mailer);
            clock += 10 * MINUTE;
            await mailer.sweep();
            await mailer.sendNow(FILE);
            const everything = [ledgerText(), logged.join('\n'), JSON.stringify(mailer.status())].join('\n');
            for (const secret of [...LIST, 'sender@example.org', SECRET, 'example.org']) {
                expect(everything).not.toContain(secret);
            }
            expect(everything).toContain('2 recipient(s)');
            expect(ledgerText()).toContain('"recipients":2');
        });

        test('status says where each outlook stands, newest entry first', async () => {
            const mailer = make();
            publish(mailer);
            expect(mailer.status()).toMatchObject({
                enabled: true, ready: true, reason: null, missing: [], previewMode: false, recipients: 2,
                holdMinutes: 10, siteUrl: 'https://www.basinwx.dev',
                outlooks: [{ filename: FILE, event: 'published', dueAt: new Date(START + 10 * MINUTE).toISOString() }],
            });
            clock += 10 * MINUTE;
            await mailer.sweep();
            const status = mailer.status();
            expect(status.outlooks).toHaveLength(1);
            expect(status.outlooks[0]).toMatchObject({ filename: FILE, event: 'sent', recipients: 2 });
            expect(status.recent.map((entry) => entry.event)).toEqual(['sent', 'sending', 'published']);
            // The directory an outlook was stored in is the box's business, not the route's.
            expect(JSON.stringify(status)).not.toContain(outlooksDir);
        });

        test('settings: port 465 means TLS unless told otherwise, and the sender defaults to the login', () => {
            expect(outlookEmailConfig({ OUTLOOK_EMAIL_SMTP_PORT: '465' }).smtpSecure).toBe(true);
            expect(outlookEmailConfig({ OUTLOOK_EMAIL_SMTP_PORT: '465', OUTLOOK_EMAIL_SMTP_SECURE: 'false' }).smtpSecure).toBe(false);
            expect(outlookEmailConfig({}).smtpPort).toBe(587);
            expect(outlookEmailConfig({}).smtpSecure).toBe(false);
            expect(outlookEmailConfig({ OUTLOOK_EMAIL_SMTP_USER: 'login@example.org' }).from).toBe('login@example.org');
            expect(outlookEmailConfig({ OUTLOOK_EMAIL_TO: 'a@example.org;b@example.org c@example.org' }).to).toHaveLength(3);
            // Its own names only: the status-report mailer's settings do not switch this on.
            expect(outlookEmailConfig({ REPORT_EMAIL_ENABLED: 'true', REPORT_EMAIL_TO: LIST[0] })).toMatchObject({ enabled: false, to: [] });
        });
    });

    describe('running in the app', () => {
        test('start begins the sweep where the box sends, and stop ends it', () => {
            const mailer = make();
            expect(mailer.start()).toBe(true);
            expect(mailer.status().sweeping).toBe(true);
            expect(mailer.start()).toBe(true); // a second start is the same timer
            mailer.stop();
            expect(mailer.status().sweeping).toBe(false);
        });

        test('the app starts it with the other background jobs, and not in a preview', () => {
            const jobs = () => ({
                backgroundRefresh: { start: () => {} },
                reportEmailService: { start: () => {} },
                outlookMailer: { started: 0, start() { this.started += 1; } },
            });
            const live = jobs();
            expect(startRuntimeBackgroundJobs({ ...live, env: {} })).toBe(true);
            expect(live.outlookMailer.started).toBe(1);
            const preview = jobs();
            expect(startRuntimeBackgroundJobs({ ...preview, env: { PREVIEW_MODE: 'true' } })).toBe(false);
            expect(preview.outlookMailer.started).toBe(0);
        });
    });

    describe('GET /api/monitoring/outlook-email', () => {
        const names = ['DATA_UPLOAD_API_KEY', ...Object.keys({
            OUTLOOK_EMAIL_ENABLED: 1, OUTLOOK_EMAIL_SMTP_HOST: 1, OUTLOOK_EMAIL_SMTP_USER: 1, OUTLOOK_EMAIL_SMTP_PASS: 1,
            OUTLOOK_EMAIL_FROM: 1, OUTLOOK_EMAIL_TO: 1, OUTLOOK_EMAIL_SITE_URL: 1, OUTLOOK_EMAIL_STATE_DIR: 1,
        })];
        let saved;

        beforeEach(() => {
            saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
            process.env.DATA_UPLOAD_API_KEY = 'k';
            _resetOutlookMailerForTests();
        });

        afterEach(() => {
            for (const name of names) {
                if (saved[name] === undefined) delete process.env[name];
                else process.env[name] = saved[name];
            }
            _resetOutlookMailerForTests();
        });

        test('needs the API key', async () => {
            await request(app).get('/api/monitoring/outlook-email').expect(401);
        });

        test('a box with no settings reports that sending is off', async () => {
            for (const name of names.slice(1)) delete process.env[name];
            const res = await request(app).get('/api/monitoring/outlook-email').set('x-api-key', 'k').expect(200);
            expect(res.body).toMatchObject({ enabled: false, ready: false, reason: 'disabled', missing: [], recipients: 0, outlooks: [], recent: [] });
            expect(res.body.timestamp).toBeDefined();
        });

        test('a configured box reports its state in counts, with no address and no password', async () => {
            Object.assign(process.env, baseEnv());
            const res = await request(app).get('/api/monitoring/outlook-email').set('x-api-key', 'k').expect(200);
            expect(res.body).toMatchObject({ enabled: true, ready: true, recipients: 2, holdMinutes: 10, siteUrl: 'https://www.basinwx.dev' });
            for (const secret of [...LIST, 'sender@example.org', SECRET]) {
                expect(res.text).not.toContain(secret);
            }
        });
    });
});
