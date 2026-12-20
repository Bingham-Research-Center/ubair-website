// Emails an ozone outlook to a list, once, a short while after it is published.
//
// How it is kept safe:
//   - Off unless OUTLOOK_EMAIL_ENABLED=true on this box, with its own OUTLOOK_EMAIL_* settings
//     (never the REPORT_EMAIL_* ones). Each box has its own switch and its own list, so the
//     same outlook arriving on .com and .dev is mailed by each only to that box's list.
//   - Nothing is mailed unless the upload route says an outlook was published while the
//     switch was on (notePublished). Turning the switch on never mails what is already there.
//   - A hold (10 minutes unless set) sits between publishing and sending, because an email
//     cannot be recalled. At send time the outlook is read again: one that has been deleted,
//     overtaken by a newer one, is more than a day old or no longer passes its check is not
//     sent, and the ledger says why. Pushing the same name again inside the hold simply means
//     the corrected text is what goes out.
//   - The ledger (logs/outlook-email/ledger.jsonl) is append-only and is the only state, so a
//     restart loses nothing. "sending" is written before the SMTP conversation and is never
//     retried by the sweep: a crash mid-send leaves at most one email, never two.
//   - An Interim Update (outlookKind) is for the website only and is never mailed.
//   - A preview app (PREVIEW_MODE=true) never sends: it carries a copy of this box's .env.
//   - Recipients go in BCC. Logs, the ledger and the status route hold counts, never addresses.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { OUTLOOK_FILE_RE, describeOutlook } from '../public/js/outlookSeasons.js';
import { outlookKind, validateOutlook } from '../public/js/outlookTemplate.js';
import { renderOutlookEmail } from './outlookEmailRender.js';
import { isPreviewMode } from './startup/backgroundJobs.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STATE_DIR = path.join(here, '../logs/outlook-email');
const DEFAULT_OUTLOOKS_DIR = path.join(here, '../public/api/static/outlooks');

export const DEFAULT_HOLD_MINUTES = 10;
export const SWEEP_INTERVAL_MS = 60 * 1000;
// An outlook issued longer ago than this is not news, and is not mailed by the sweep.
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

const ADDRESS_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const ANY_ADDRESS_RE = /[^\s@<>,;:"'()]+@[^\s@<>,;:"'()]+/g;

const isTrue = (value) => ['true', '1', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());

/** An error's message with any address in it removed, for a log or the ledger. */
const scrub = (message) => String(message ?? '').replace(ANY_ADDRESS_RE, '<address>').slice(0, 300);

/**
 * This box's outlook-email settings, read from OUTLOOK_EMAIL_*.
 *
 * `missing` names what must be set before the list can be mailed; `missingForTest` names what
 * a one-off test send to a stated address needs (no list, no switch). Names only, never values.
 */
export function outlookEmailConfig(env = process.env) {
    const text = (name) => String(env[name] ?? '').trim();
    const port = Number.parseInt(text('OUTLOOK_EMAIL_SMTP_PORT') || '587', 10);
    const hold = Number.parseFloat(text('OUTLOOK_EMAIL_HOLD_MINUTES'));
    const entries = text('OUTLOOK_EMAIL_TO').split(/[\s,;]+/).filter(Boolean);
    const to = entries.filter((entry) => ADDRESS_RE.test(entry));

    const config = {
        enabled: isTrue(env.OUTLOOK_EMAIL_ENABLED),
        preview: isPreviewMode(env),
        smtpHost: text('OUTLOOK_EMAIL_SMTP_HOST'),
        smtpPort: port,
        smtpSecure: text('OUTLOOK_EMAIL_SMTP_SECURE') ? isTrue(env.OUTLOOK_EMAIL_SMTP_SECURE) : port === 465,
        smtpUser: text('OUTLOOK_EMAIL_SMTP_USER'),
        smtpPass: String(env.OUTLOOK_EMAIL_SMTP_PASS ?? ''),
        from: text('OUTLOOK_EMAIL_FROM') || text('OUTLOOK_EMAIL_SMTP_USER'),
        replyTo: text('OUTLOOK_EMAIL_REPLY_TO'),
        to,
        siteUrl: text('OUTLOOK_EMAIL_SITE_URL'),
        holdMinutes: Number.isFinite(hold) && hold >= 0 ? hold : DEFAULT_HOLD_MINUTES,
        subjectPrefix: text('OUTLOOK_EMAIL_SUBJECT_PREFIX'),
        stateDir: text('OUTLOOK_EMAIL_STATE_DIR') || DEFAULT_STATE_DIR,
    };

    const smtp = [
        ['OUTLOOK_EMAIL_SMTP_HOST', config.smtpHost],
        ['OUTLOOK_EMAIL_SMTP_PORT', Number.isInteger(port) && port > 0],
        ['OUTLOOK_EMAIL_SMTP_USER', config.smtpUser],
        ['OUTLOOK_EMAIL_SMTP_PASS', config.smtpPass],
        ['OUTLOOK_EMAIL_FROM', config.from],
        ['OUTLOOK_EMAIL_SITE_URL', /^https?:\/\/\S+$/.test(config.siteUrl)],
    ].filter(([, ok]) => !ok).map(([name]) => name);
    const list = [];
    if (to.length === 0) list.push('OUTLOOK_EMAIL_TO');
    else if (to.length !== entries.length) list.push('OUTLOOK_EMAIL_TO (an entry is not an address)');

    config.missingForTest = smtp;
    config.missing = [...smtp, ...list];
    return config;
}

async function defaultCreateTransport(config) {
    let nodemailer;
    try {
        nodemailer = (await import('nodemailer')).default;
    } catch {
        throw new Error('nodemailer is not installed: run npm install');
    }
    return nodemailer.createTransport({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpSecure,
        auth: { user: config.smtpUser, pass: config.smtpPass },
    });
}

export class OutlookMailer {
    /**
     * @param env              the environment to read OUTLOOK_EMAIL_* and PREVIEW_MODE from
     * @param now              () => epoch ms; injected by tests
     * @param createTransport  async (config) => a nodemailer transport; injected by tests
     * @param render           renderOutlookEmail, or a stand-in
     * @param validate         (markdown, { filename }) => { ok, errors }
     * @param outlooksDir      where outlooks are served from, when notePublished is not told
     * @param log              console, or a stand-in
     */
    constructor({
        env = process.env,
        now = () => Date.now(),
        createTransport = defaultCreateTransport,
        render = renderOutlookEmail,
        validate = validateOutlook,
        outlooksDir = DEFAULT_OUTLOOKS_DIR,
        log = console,
    } = {}) {
        this.config = outlookEmailConfig(env);
        this.now = now;
        this.createTransport = createTransport;
        this.render = render;
        this.validate = validate;
        this.outlooksDir = outlooksDir;
        this.log = log;
        this.ledgerPath = path.join(this.config.stateDir, 'ledger.jsonl');
        this.timer = null;
        this.sweeping = false;
        this.transport = null;
    }

    /** Whether this box may mail the list, and if not, the one reason. */
    canSend() {
        if (!this.config.enabled) return { ok: false, reason: 'disabled' };
        if (this.config.preview) return { ok: false, reason: 'preview_mode' };
        if (this.config.missing.length) return { ok: false, reason: 'not_configured' };
        return { ok: true, reason: null };
    }

    // ── ledger ───────────────────────────────────────────────────────────────────────────

    #append(event, filename, extra = {}) {
        const entry = { at: new Date(this.now()).toISOString(), event, filename, ...extra };
        fs.mkdirSync(path.dirname(this.ledgerPath), { recursive: true });
        fs.appendFileSync(this.ledgerPath, `${JSON.stringify(entry)}\n`);
        return entry;
    }

    /** Every ledger entry, oldest first. A line that cannot be read is passed over. */
    events() {
        let raw;
        try {
            raw = fs.readFileSync(this.ledgerPath, 'utf8');
        } catch {
            return [];
        }
        const entries = [];
        for (const line of raw.split('\n')) {
            if (!line.trim()) continue;
            try {
                const entry = JSON.parse(line);
                if (entry && typeof entry.filename === 'string' && typeof entry.event === 'string') entries.push(entry);
            } catch {
                // A torn line from a crash mid-write: the entries around it still count.
            }
        }
        return entries;
    }

    /** filename -> where it stands: its last state-changing entry. */
    #states() {
        const states = new Map();
        for (const entry of this.events()) {
            if (entry.event === 'resend_requested') continue;
            const previous = states.get(entry.filename);
            // The directory is recorded when the outlook is published and carried forward.
            states.set(entry.filename, { ...entry, dir: entry.dir ?? previous?.dir });
        }
        return states;
    }

    // ── publishing ───────────────────────────────────────────────────────────────────────

    /**
     * Called by the upload route when it has accepted and stored an outlook.
     *
     * @param filename  the outlook's name
     * @param isNew     false when a file of that name was already there (a re-send)
     * @param dir       the directory it was stored in
     * @returns {{ noted: boolean, reason: string|null, dueAt?: string }}
     */
    notePublished({ filename, isNew, dir } = {}) {
        const { ok, reason } = this.canSend();
        if (!ok) return { noted: false, reason };
        if (!OUTLOOK_FILE_RE.test(filename ?? '')) return { noted: false, reason: 'not_an_outlook' };

        const state = this.#states().get(filename);
        if (state?.event === 'published') return { noted: false, reason: 'already_pending' };
        // A withdrawn outlook that is published afresh is a new outlook. Anything else that
        // has been through here once is mailed again only by an explicit resend.
        const withdrawn = state?.event === 'skipped' && state.reason === 'withdrawn';
        if (state && !withdrawn) return { noted: false, reason: 'already_handled' };
        // A re-send of a file this ledger has never seen was published before the switch went
        // on (or by another route): the backlog is never mailed.
        if (!isNew) return { noted: false, reason: 'resend_of_earlier_outlook' };
        // Read again at send time too: a re-push inside the hold can change the title.
        if (this.#isInterim(path.join(dir ?? this.outlooksDir, filename))) return { noted: false, reason: 'interim' };

        const dueAt = new Date(this.now() + this.config.holdMinutes * 60 * 1000).toISOString();
        this.#append('published', filename, { dueAt, dir: dir ?? this.outlooksDir });
        this.log.log(`[OutlookEmail] ${filename} published; due to be sent to ${this.config.to.length} recipient(s) at ${dueAt}`);
        return { noted: true, reason: null, dueAt };
    }

    // ── sending ──────────────────────────────────────────────────────────────────────────

    /** Send every held outlook whose hold has run out. Returns what happened to each. */
    async sweep() {
        if (this.sweeping || !this.canSend().ok) return [];
        this.sweeping = true;
        try {
            const results = [];
            for (const [filename, state] of this.#states()) {
                if (state.event !== 'published' || Date.parse(state.dueAt) > this.now()) continue;
                results.push(await this.#deliver(filename, { dir: state.dir, manual: false }));
            }
            return results;
        } finally {
            this.sweeping = false;
        }
    }

    /**
     * Send one outlook to the list now, by request (`--resend`). It skips the hold and the
     * "newest" and "a day old" tests, which are the sweep's; it still needs the switch on,
     * the file present and the outlook valid.
     */
    async sendNow(filename, { manual = true } = {}) {
        const { ok, reason } = this.canSend();
        if (!ok) return { filename, sent: false, reason };
        if (!OUTLOOK_FILE_RE.test(filename ?? '')) return { filename, sent: false, reason: 'not_an_outlook' };
        const dir = this.#states().get(filename)?.dir ?? this.outlooksDir;
        if (manual) this.#append('resend_requested', filename);
        return this.#deliver(filename, { dir, manual });
    }

    /** Whether the file is an Interim Update. One that cannot be read is left to #deliver. */
    #isInterim(file) {
        try {
            return outlookKind(fs.readFileSync(file, 'utf8')) === 'interim';
        } catch {
            return false;
        }
    }

    #newestOutlook(dir) {
        let newest = null;
        for (const name of fs.readdirSync(dir)) {
            const info = describeOutlook(name);
            if (info && (!newest || info.issued > newest.issued)) newest = info;
        }
        return newest?.filename ?? null;
    }

    async #deliver(filename, { dir = this.outlooksDir, manual }) {
        const skip = (reason, extra = {}) => {
            this.#append('skipped', filename, { reason, ...extra });
            this.log.log(`[OutlookEmail] ${filename} not sent: ${reason}`);
            return { filename, sent: false, reason };
        };

        const file = path.join(dir, filename);
        let markdown;
        try {
            markdown = fs.readFileSync(file, 'utf8');
        } catch {
            return skip('withdrawn');
        }
        if (outlookKind(markdown) === 'interim') return skip('interim');
        if (!manual) {
            if (this.#newestOutlook(dir) !== filename) return skip('superseded');
            if (this.now() - describeOutlook(filename).issued.getTime() > MAX_AGE_MS) return skip('too_old');
        }
        const checked = this.validate(markdown, { filename });
        if (!checked.ok) return skip('invalid', { detail: scrub(checked.errors?.[0]) });

        const failed = (stage, error) => {
            this.#append('failed', filename, { stage, error: scrub(error.message) });
            this.log.error(`[OutlookEmail] ${filename} failed at ${stage}: ${scrub(error.message)}`);
            return { filename, sent: false, reason: `failed_${stage}` };
        };

        let message;
        try {
            message = await this.render({ filename, markdown, siteUrl: this.config.siteUrl });
        } catch (error) {
            return failed('render', error);
        }

        const recipients = this.config.to.length;
        // Written before the SMTP conversation, and never retried by the sweep: if the process
        // dies from here on, the list has had the email once or not at all.
        this.#append('sending', filename, { recipients });
        try {
            const info = await this.#send({ ...message, bcc: this.config.to });
            this.#append('sent', filename, { recipients, messageId: scrub(info?.messageId) });
            this.log.log(`[OutlookEmail] ${filename} sent to ${recipients} recipient(s)`);
            return { filename, sent: true, reason: null, recipients };
        } catch (error) {
            return failed('smtp', error);
        }
    }

    async #transport() {
        if (!this.transport) this.transport = await this.createTransport(this.config);
        return this.transport;
    }

    async #send({ subject, html, text, images = [], to, bcc }) {
        const transport = await this.#transport();
        const prefix = this.config.subjectPrefix ? `${this.config.subjectPrefix} ` : '';
        return transport.sendMail({
            from: this.config.from,
            // A list is addressed in BCC, with the sender as the visible recipient, so no
            // subscriber sees another's address.
            to: to ?? this.config.from,
            ...(bcc ? { bcc } : {}),
            ...(this.config.replyTo ? { replyTo: this.config.replyTo } : {}),
            subject: `${prefix}${subject}`,
            html,
            text,
            attachments: images.map((image) => ({ ...image, contentDisposition: 'inline' })),
            // Tells mail systems this is a machine's message, so out-of-office replies stay home.
            headers: { 'Auto-Submitted': 'auto-generated' },
        });
    }

    // ── by hand (scripts/outlook-email.mjs) ──────────────────────────────────────────────

    /** Log in to the SMTP server and log out again. Sends nothing. */
    async verify() {
        if (this.config.missingForTest.length) {
            throw new Error(`not configured: ${this.config.missingForTest.join(', ')}`);
        }
        await (await this.#transport()).verify();
        return true;
    }

    /**
     * Send one outlook file to one stated address, as a test. It reads neither the list nor
     * the ledger, and writes to neither; it works with the switch off.
     */
    async sendFileTo(file, address) {
        if (!ADDRESS_RE.test(address ?? '')) throw new Error('--to needs one email address');
        if (this.config.missingForTest.length) {
            throw new Error(`not configured: ${this.config.missingForTest.join(', ')}`);
        }
        const filename = path.basename(file);
        const markdown = fs.readFileSync(file, 'utf8');
        if (outlookKind(markdown) === 'interim') throw new Error('an Interim Update is for the website only and is never emailed');
        const message = await this.render({ filename, markdown, siteUrl: this.config.siteUrl });
        const info = await this.#send({ ...message, to: address });
        return { filename, subject: message.subject, messageId: info?.messageId ?? null };
    }

    // ── reporting ────────────────────────────────────────────────────────────────────────

    /** Where things stand, for GET /api/monitoring/outlook-email and `--status`. No addresses. */
    status(limit = 20) {
        const { ok, reason } = this.canSend();
        const events = this.events();
        const strip = ({ dir, ...entry }) => entry;
        return {
            enabled: this.config.enabled,
            ready: ok,
            reason,
            // Named only once the switch is on: an unconfigured box that is switched off is in order.
            missing: this.config.enabled ? this.config.missing : [],
            previewMode: this.config.preview,
            recipients: this.config.to.length,
            holdMinutes: this.config.holdMinutes,
            siteUrl: this.config.siteUrl || null,
            sweeping: this.timer !== null,
            outlooks: [...this.#states().values()].map(strip).slice(-limit).reverse(),
            recent: events.map(strip).slice(-limit).reverse(),
        };
    }

    // ── lifecycle ────────────────────────────────────────────────────────────────────────

    /** Begin the sweep. Returns false, and says why once, when this box does not send. */
    start() {
        const { ok, reason } = this.canSend();
        if (!ok) {
            const detail = reason === 'not_configured' ? ` (${this.config.missing.join(', ')})` : '';
            if (this.config.enabled) this.log.log(`[OutlookEmail] switched on but not sending: ${reason}${detail}`);
            return false;
        }
        if (this.timer) return true;
        const tick = () => {
            this.sweep().catch((error) => this.log.error(`[OutlookEmail] sweep failed: ${scrub(error.message)}`));
        };
        this.timer = setInterval(tick, SWEEP_INTERVAL_MS);
        this.timer.unref?.();
        // At once, too: an outlook whose hold ran out while the app was down is due now.
        tick();
        this.log.log(`[OutlookEmail] on: ${this.config.to.length} recipient(s), ${this.config.holdMinutes}-minute hold`);
        return true;
    }

    stop() {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }
}

let mailer = null;

/** The app's one mailer, built from process.env the first time it is asked for. */
export function getOutlookMailer() {
    if (!mailer) mailer = new OutlookMailer();
    return mailer;
}

export function _resetOutlookMailerForTests() {
    mailer?.stop();
    mailer = null;
}
