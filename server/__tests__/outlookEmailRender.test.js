import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';
import { repoRoot, scanJs } from '../../scripts/style-scan.mjs';
import { outlookEmailSubject, previewHtml, renderOutlookEmail } from '../outlookEmailRender.js';
import { loadThemeTokens, TOKENS_CSS } from '../themeTokens.js';
import { PAGE_CAVEATS } from '../../public/js/disclaimers.js';

// The ozone outlook as an email (server/outlookEmailRender.js). An email client reads no
// stylesheet, so every colour is written inline, and every one must be a token's own value:
// the email follows tokens.css, and no script holds a colour.

const read = (file) => fs.readFileSync(path.join(repoRoot, file), 'utf8');
const SITE = 'https://www.basinwx.dev';
const FILE = 'outlook_20260306_1300.md';
const tokens = loadThemeTokens();

const OUTLOOK = `## Uintah Basin Winter Ozone: **Official Outlook**
### **Two-Week Overview**: a late chance of ozone
Issued: 1.00pm Mountain Time, 6 March 2026

### Day 1–5 (Fri 6 Mar -- Tue 10 Mar):
NO RISK OF ELEVATED OZONE

HIGH CONFIDENCE

Snow is thin. See [the outlooks page](/forecast_outlooks) and https://www.weather.gov/slc/ for more.

### Day 6–10 (Wed 11 Mar -- Sun 15 Mar):
LOW RISK OF ELEVATED OZONE

MEDIUM CONFIDENCE

Warmer, and "too warm" for snow.

### Day 11–15 (Mon 16 Mar -- Fri 20 Mar):
SOME RISK OF ELEVATED OZONE

LOW CONFIDENCE

A 1-in-5 chance of heavy snow.

----

### Extended discussion

- More sun mixes the Basin's air.

----

#### Forecasters: Lawson (meteo) and Lyman (chem)

# Further Resources
> Please [contact us](https://www.usu.edu/binghamresearch/contact-us).

![Bingham Research Center, Utah State University](/api/static/outlooks/BRS_01_UStateLeft_Navy.png)
`;

const render = (overrides = {}) => renderOutlookEmail({ filename: FILE, markdown: OUTLOOK, siteUrl: SITE, year: 2026, ...overrides });

describe('renderOutlookEmail', () => {
    test('gives a subject, an HTML part and a text part', async () => {
        const { subject, html, text } = await render();
        expect(subject).toBe('BasinWx ozone outlook, 6 Mar 2026: No risk days 1–5, Low risk days 6–10, Some risk days 11–15');
        expect(html).toMatch(/^<!DOCTYPE html>/);
        expect(html).toContain('Issued 6 Mar 2026, 1:00 pm MT · 2025–26 season');
        expect(text).toMatch(/^BasinWx ozone outlook\nIssued 6 Mar 2026, 1:00 pm MT · 2025–26 season\n/);
    });

    test('every colour is the token\'s own value', async () => {
        const { html } = await render();
        const c = tokens.colour;
        // Ink header with the teal rule under it.
        expect(html).toContain(`background-color:${c('--color-brand')};border-bottom:4px solid ${c('--color-accent')};`);
        expect(html).toContain(`color:${c('--color-on-brand')};">BasinWx</p>`);
        // The same risk pills as the pages, each on its own fill and ink.
        for (const [name, phrase] of [['none', 'NO RISK'], ['low', 'LOW RISK'], ['some', 'SOME RISK']]) {
            expect(html).toContain(`border:1px solid ${c(`--risk-${name}-ink`)};background-color:${c(`--risk-${name}-fill`)};`
                + `color:${c(`--risk-${name}-ink`)};font-weight:700;white-space:nowrap;">&nbsp;${phrase}&nbsp;</span>`);
        }
        // Confidence on the status colours: HIGH is good news, LOW is not.
        expect(html).toContain(`<span style="color:${c('--status-good')};font-weight:700;">HIGH CONFIDENCE</span>`);
        expect(html).toContain(`<span style="color:${c('--status-warning')};font-weight:700;">MEDIUM CONFIDENCE</span>`);
        expect(html).toContain(`<span style="color:${c('--status-danger')};font-weight:700;">LOW CONFIDENCE</span>`);

        // And nothing else: every hex in the message is some token's resolved colour.
        const known = new Set(Object.keys(tokens.light).map((name) => tokens.value(name).toLowerCase()));
        const used = [...new Set(html.match(/#[0-9a-f]{3,8}\b/gi).map((hex) => hex.toLowerCase()))];
        expect(used.length).toBeGreaterThan(8);
        expect(used.filter((hex) => !known.has(hex))).toEqual([]);
    });

    test('a retheme reaches the email: it follows the tokens it is given', async () => {
        const other = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tokens-')), 'tokens.css');
        fs.writeFileSync(other, read('public/css/theme/tokens.css').replace(/--accent-600:\s*[^;]+;/, '--accent-600: #123456;'));
        const { html } = await render({ tokens: loadThemeTokens(other) });
        expect(html).toContain('border-bottom:4px solid #123456;');
        fs.rmSync(path.dirname(other), { recursive: true, force: true });
    });

    test('a token that is missing or is not a plain colour stops the email', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tokens-'));
        const css = read('public/css/theme/tokens.css');
        fs.writeFileSync(path.join(dir, 'named.css'), css.replace(/--risk-high-ink:\s*[^;]+;/, '--risk-high-ink: darkred;'));
        fs.writeFileSync(path.join(dir, 'gone.css'), css.replace(/--risk-high-ink:\s*[^;]+;/, ''));
        const high = OUTLOOK.replace('SOME RISK', 'HIGH RISK');
        await expect(render({ markdown: high, tokens: loadThemeTokens(path.join(dir, 'named.css')) }))
            .rejects.toThrow('token --risk-high-ink is not a hex colour (darkred)');
        await expect(render({ markdown: high, tokens: loadThemeTokens(path.join(dir, 'gone.css')) }))
            .rejects.toThrow('token --risk-high-ink is not defined');
        fs.rmSync(dir, { recursive: true, force: true });
    });

    test('nothing in the message needs a stylesheet, and every address is absolute', async () => {
        const { html } = await render();
        expect(html).not.toMatch(/class=/);
        expect(html).not.toMatch(/var\(--/);
        expect(html).not.toMatch(/<style|<link|<script/i);
        const addresses = [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
        expect(addresses.length).toBeGreaterThanOrEqual(5);
        for (const address of addresses) expect(address).toMatch(/^(https?:\/\/|mailto:|cid:)/);
        expect(html).toContain(`href="${SITE}/forecast_outlooks"`);
        // A bare address in the text is linked, as on the page.
        expect(html).toContain('href="https://www.weather.gov/slc/"');
        // The header is words, not the SVG wordmark, which many mail clients will not draw.
        expect(html).not.toMatch(/\.svg/);
    });

    test('the picture at the foot travels inside the message; any other stays an address', async () => {
        const logo = 'BRS_01_UStateLeft_Navy.png';
        const { html, images } = await render({
            markdown: `${OUTLOOK}\n![twice](/api/static/outlooks/${logo})\n![a chart](https://www.weather.gov/chart.png)\n![gone](/api/static/outlooks/not_here.png)\n`,
        });
        expect(images).toEqual([{ cid: `${logo}@basinwx`, filename: logo, contentType: 'image/png', content: expect.any(Buffer) }]);
        expect(images[0].content.equals(fs.readFileSync(path.join(repoRoot, 'public/api/static/outlooks', logo)))).toBe(true);
        // Its width is stated, and is never more than the card holds: Outlook ignores max-width.
        const tag = html.match(/<img src="cid:[^>]*>/)[0];
        expect(tag).toContain(`src="cid:${logo}@basinwx"`);
        expect(Number(tag.match(/width="(\d+)"/)[1])).toBe(582);
        expect(html).toContain('src="https://www.weather.gov/chart.png"');
        expect(html).toContain(`src="${SITE}/api/static/outlooks/not_here.png"`);
        expect(previewHtml({ html, images })).toContain('src="data:image/png;base64,');
        expect(previewHtml({ html, images })).not.toContain('cid:');
    });

    test('it says which kind the outlook is, so a sender can refuse an Interim Update', async () => {
        expect((await render()).kind).toBe('official');
        expect((await render({ markdown: OUTLOOK.replace('Official Outlook', 'Interim Update') })).kind).toBe('interim');
    });

    test('raw HTML in an outlook reaches a mailbox as text, never as markup', async () => {
        const { html } = await render({
            markdown: OUTLOOK.replace('Snow is thin.', 'Snow <b>is</b> thin. <img src=x onerror=alert(1)> <script>alert(1)</script>'),
        });
        expect(html).toContain('Snow &lt;b&gt;is&lt;/b&gt; thin. &lt;img src=x onerror=alert(1)&gt; &lt;script&gt;alert(1)&lt;/script&gt;');
        expect(html).not.toMatch(/<script|<b>|onerror=alert\(1\)>/);
    });

    test('a link that is not a web or mail address is not a link', async () => {
        const { html } = await render({ markdown: OUTLOOK.replace('(/forecast_outlooks)', '(javascript:alert(1))') });
        expect(html).not.toMatch(/href="javascript:/);
    });

    test('the footer carries the page\'s caveat, the copyright line and a link to this outlook on the site', async () => {
        const { html, text } = await render();
        const web = `${SITE}/forecast_outlooks?file=${FILE}`;
        expect(html).toContain(`<a href="${web}"`);
        expect(html).toContain(PAGE_CAVEATS['/forecast_outlooks']);
        expect(html).toContain('© 2026 Bingham Research Center, Utah State University.');
        expect(text).toContain(`Read this outlook on BasinWx: ${web}\n${PAGE_CAVEATS['/forecast_outlooks']}\n© 2026 Bingham Research Center, Utah State University.\n`);
    });

    test('the text part drops the image, writes links out and keeps the forecasters\' lines', async () => {
        const { text } = await render();
        expect(text).not.toMatch(/!\[|\]\(|\*\*|^#+ /m);
        expect(text).toContain(`See the outlooks page (${SITE}/forecast_outlooks) and https://www.weather.gov/slc/ for more.`);
        expect(text).toContain('Day 1–5 (Fri 6 Mar -- Tue 10 Mar):\nNO RISK OF ELEVATED OZONE\n\nHIGH CONFIDENCE\n');
        expect(text).toContain('Two-Week Overview: a late chance of ozone');
        expect(text).not.toContain('BRS_01_UStateLeft_Navy.png');
    });

    test('it needs a real outlook name, some text and the site\'s address', async () => {
        await expect(render({ filename: 'draft_20260306_1300.md' })).rejects.toThrow("is not an outlook's filename");
        await expect(render({ markdown: '  ' })).rejects.toThrow('the outlook is empty');
        await expect(render({ siteUrl: undefined })).rejects.toThrow('needs siteUrl');
        await expect(render({ siteUrl: 'ftp://example.org' })).rejects.toThrow('must be an http(s) address');
    });
});

describe('outlookEmailSubject', () => {
    // The three windows' risk lines, replaced in order.
    const withRisks = (...lines) => {
        let window = 0;
        return OUTLOOK.replace(/^(?:NO|LOW|SOME) RISK OF ELEVATED OZONE$/gm, () => lines[window++]);
    };

    test('names days 1–5, then only a later window whose risk is higher', () => {
        const risk = (word) => `${word} RISK OF ELEVATED OZONE`;
        expect(outlookEmailSubject(FILE, withRisks(risk('NO'), risk('NO'), risk('NO'))))
            .toBe('BasinWx ozone outlook, 6 Mar 2026: No risk days 1–5');
        expect(outlookEmailSubject(FILE, withRisks(risk('LOW'), risk('NO'), risk('HIGH'))))
            .toBe('BasinWx ozone outlook, 6 Mar 2026: Low risk days 1–5, High risk days 11–15');
        expect(outlookEmailSubject(FILE, withRisks(risk('HIGH'), risk('MODERATE'), risk('SOME'))))
            .toBe('BasinWx ozone outlook, 6 Mar 2026: High risk days 1–5');
    });

    test('says only what the outlook\'s own risk lines say', () => {
        // No risk line anywhere: the subject stops at the date. It never guesses "No risk".
        expect(outlookEmailSubject(FILE, withRisks('Quiet.', 'Quiet.', 'Quiet.'))).toBe('BasinWx ozone outlook, 6 Mar 2026');
        // Days 1–5 unreadable, days 6–10 stated: the window that is stated is the one named.
        expect(outlookEmailSubject(FILE, withRisks('Quiet.', 'SOME RISK OF ELEVATED OZONE', 'Quiet.')))
            .toBe('BasinWx ozone outlook, 6 Mar 2026: Some risk days 6–10');
        expect(() => outlookEmailSubject('notes.md', OUTLOOK)).toThrow();
    });
});

describe('what the email is built with', () => {
    test('the pages and the email render markdown with the same markdown-it', () => {
        const pin = JSON.parse(read('package.json')).dependencies['markdown-it'];
        // An exact version, not a range: `npm install` on each box must fetch this one.
        expect(pin).toMatch(/^\d+\.\d+\.\d+$/);
        for (const view of ['views/index.html', 'views/forecast_outlooks.html']) {
            const cdn = read(view).match(/cdnjs\.cloudflare\.com\/ajax\/libs\/markdown-it\/([\d.]+)\/markdown-it\.min\.js/);
            expect([view, cdn?.[1]]).toEqual([view, pin]);
        }
        const installed = createRequire(import.meta.url)('markdown-it/package.json').version;
        expect(installed).toBe(pin);
    });

    test('no script behind the email holds a colour', () => {
        for (const file of ['server/outlookEmailRender.js', 'server/outlookMailer.js', 'server/themeTokens.js',
            'scripts/outlook-email.mjs', 'public/js/outlook-highlight.js']) {
            expect([file, scanJs(read(file)).color]).toEqual([file, 0]);
        }
        expect(TOKENS_CSS).toBe(path.join(repoRoot, 'public/css/theme/tokens.css'));
    });
});

describe('scripts/outlook-email.mjs --render', () => {
    const script = path.join(repoRoot, 'scripts/outlook-email.mjs');
    const run = (...args) => spawnSync(process.execPath, [script, ...args], {
        encoding: 'utf8', cwd: os.tmpdir(), env: { PATH: process.env.PATH },
    });
    let dir;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outlook-email-cli-'));
        fs.writeFileSync(path.join(dir, FILE), OUTLOOK);
    });
    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    test('writes the two parts to look at, and sends nothing', () => {
        const out = path.join(dir, 'out');
        const result = run('--render', path.join(dir, FILE), '--out', out, '--site', SITE);
        expect(result.status).toBe(0);
        expect(result.stdout).toContain('Subject: BasinWx ozone outlook, 6 Mar 2026: No risk days 1–5');
        expect(fs.readdirSync(out).sort()).toEqual(['outlook_20260306_1300.html', 'outlook_20260306_1300.json', 'outlook_20260306_1300.txt']);
        // The .html is for a browser; the .json is the message itself, for another sender.
        const message = JSON.parse(fs.readFileSync(path.join(out, 'outlook_20260306_1300.json'), 'utf8'));
        expect(Object.keys(message).sort()).toEqual(['filename', 'html', 'images', 'kind', 'subject', 'text']);
        expect(message).toMatchObject({ filename: FILE, kind: 'official' });
        expect(Object.keys(message.images[0]).sort()).toEqual(['base64', 'cid', 'contentType', 'filename']);
        expect(message.html).toContain(`src="cid:${message.images[0].cid}"`);
        expect(fs.readFileSync(path.join(out, 'outlook_20260306_1300.html'), 'utf8')).not.toContain('cid:');
    });

    // brc-data-ops bin/issue-outlook takes exactly these files from the repo and runs --render
    // with markdown-it alone beside them. A new import here breaks the outlook email at CHPC.
    test('--render runs from these files and markdown-it alone', () => {
        const alone = path.join(dir, 'alone');
        for (const file of [
            'package.json', 'scripts/outlook-email.mjs', 'server/outlookEmailRender.js', 'server/themeTokens.js',
            'public/js/disclaimers.js', 'public/js/outlook-highlight.js', 'public/js/outlookSeasons.js',
            'public/js/outlookTemplate.js', 'public/css/theme/tokens.css',
            'public/api/static/outlooks/BRS_01_UStateLeft_Navy.png',
        ]) {
            fs.mkdirSync(path.dirname(path.join(alone, file)), { recursive: true });
            fs.copyFileSync(path.join(repoRoot, file), path.join(alone, file));
        }
        fs.mkdirSync(path.join(alone, 'node_modules'));
        const packages = path.dirname(path.dirname(createRequire(import.meta.url).resolve('markdown-it/package.json')));
        fs.symlinkSync(path.join(packages, 'markdown-it'), path.join(alone, 'node_modules/markdown-it'));
        const result = spawnSync(process.execPath, [path.join(alone, 'scripts/outlook-email.mjs'),
            '--render', path.join(dir, FILE), '--out', path.join(dir, 'out'), '--site', SITE],
        { encoding: 'utf8', cwd: dir, env: { PATH: process.env.PATH } });
        expect([result.status, result.stderr.replace(/^\(.*\n/gm, '')]).toEqual([0, '']);
    });

    test('refuses to write inside a live checkout', () => {
        // Prod's path: it does not exist on the dev box or in CI, so even a failure of the
        // refusal could write nothing anywhere that is served.
        const live = '/var/www/ubair-website/public/email-preview';
        const result = run('--render', path.join(dir, FILE), '--out', live, '--site', SITE);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('is inside a live checkout');
        expect(fs.existsSync(live)).toBe(false);
    });

    test('with no settings, it says sending is off and that a test send is not configured', () => {
        expect(run('--status').stdout).toContain('Sending is OFF: disabled');
        const verify = run('--verify');
        expect(verify.status).toBe(1);
        expect(verify.stderr).toContain('not configured: OUTLOOK_EMAIL_SMTP_HOST');
        const send = run('--send', path.join(dir, FILE), '--to', 'someone@example.org');
        expect(send.status).toBe(1);
        expect(send.stderr).toContain('not configured');
        expect(run('--resend', FILE, '--confirm').status).toBe(1);
        expect(run('--render', path.join(dir, FILE), '--out', path.join(dir, 'out')).status).toBe(2);
        expect(run('--nonsense').status).toBe(2);
    });
});
