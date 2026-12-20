// The ozone outlook as an email: the forecasters' markdown turned into one HTML message and
// one plain-text message that say the same thing.
//
// An email client reads no stylesheet and no CSS variable, so every colour is written inline.
// None is held here: each comes from public/css/theme/tokens.css through server/themeTokens.js
// at the moment the message is built, so the email is Ink + Teal for as long as the site is,
// with the same risk pills. A token that is missing or is not a plain colour throws, and the
// caller sends nothing.
//
// The markdown is rendered by the same markdown-it version the pages load (13.0.1, pinned in
// package.json and checked against the views by outlookEmailRender.test.js), with raw HTML
// off: whatever the file holds reaches a mailbox as text, never as markup.
//
// The picture at the foot of an outlook travels inside the message (a "cid:" image), because
// Outlook and others do not fetch remote pictures until the reader asks.
//
// This file and what it imports are also run on their own at CHPC, which takes just these files
// from the repo (brc-data-ops bin/issue-outlook; the list is in outlookEmailRender.test.js). Do
// not import a server module here.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { describeOutlook } from '../public/js/outlookSeasons.js';
import { highlightRiskWords } from '../public/js/outlook-highlight.js';
import { PAGE_CAVEATS, copyrightLine } from '../public/js/disclaimers.js';
import { outlookKind, outlookRisk } from '../public/js/outlookTemplate.js';
import { loadThemeTokens } from './themeTokens.js';

const OUTLOOKS_PAGE = '/forecast_outlooks';
const OUTLOOKS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/api/static/outlooks');
const OUTLOOK_PNG_RE = /^\/api\/static\/outlooks\/([\w-]+\.png)$/i;
const CARD_WIDTH = 640;
const BODY_WIDTH = CARD_WIDTH - 2 * 28 - 2;   // less the side padding and the border
const BLOCKS = [[1, 5], [6, 10], [11, 15]];
const RISK_ORDER = ['NO', 'LOW', 'SOME', 'MODERATE', 'HIGH'];

// What highlightRiskWords calls each pill, and the token pair that colours it.
const RISK_TOKENS = { no: 'none', low: 'low', some: 'some', moderate: 'moderate', high: 'high' };
const CONFIDENCE_TOKENS = { high: '--status-good', medium: '--status-warning', low: '--status-danger' };

const escapeHtml = (text) => String(text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const sentenceCase = (word) => word.charAt(0) + word.slice(1).toLowerCase();

/** `siteUrl` as an origin with no trailing slash, or an error: every link is built on it. */
function siteOrigin(siteUrl) {
    let url;
    try {
        url = new URL(siteUrl);
    } catch {
        throw new Error('renderOutlookEmail needs siteUrl, the https address of the site (OUTLOOK_EMAIL_SITE_URL)');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error(`siteUrl must be an http(s) address (got ${url.protocol})`);
    }
    return url.origin;
}

/** A link or image address as an absolute one, or null if it cannot be made so. */
function absoluteUrl(href, origin) {
    try {
        const url = new URL(href, `${origin}/`);
        return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

/**
 * The subject, in fixed words: the site, the issue date, the risk for days 1–5, and any later
 * window whose risk is higher. Built only from the outlook's own risk lines; a window with no
 * risk line is left out, and with none at all the subject stops at the date.
 */
export function outlookEmailSubject(filename, markdown) {
    const info = describeOutlook(filename);
    if (!info) throw new Error(`${filename} is not an outlook's filename`);
    const risks = BLOCKS.map(([from, to]) => ({ from, to, risk: outlookRisk(markdown, from, to) }));
    const named = [];
    let worst = -1;
    for (const { from, to, risk } of risks) {
        if (!risk) continue;
        const rank = RISK_ORDER.indexOf(risk);
        if (named.length === 0 || rank > worst) {
            named.push(`${sentenceCase(risk)} risk days ${from}–${to}`);
            worst = Math.max(worst, rank);
        }
    }
    const head = `BasinWx ozone outlook, ${info.date}`;
    return named.length ? `${head}: ${named.join(', ')}` : head;
}

/** The picture behind `url` if it is a PNG this repo serves beside the outlooks, else null. */
function ownPicture(url, origin) {
    const { origin: from, pathname } = new URL(url);
    const filename = from === origin ? pathname.match(OUTLOOK_PNG_RE)?.[1] : null;
    if (!filename) return null;
    let content;
    try {
        content = fs.readFileSync(path.join(OUTLOOKS_DIR, filename));
    } catch {
        return null;   // not in this checkout: the reader's mail program fetches it
    }
    // A PNG states its width in bytes 16-19.
    return { cid: `${filename}@basinwx`, filename, contentType: 'image/png', content, width: content.readUInt32BE(16) };
}

/** The inline styles, every colour resolved from the tokens. */
function buildStyles(tokens) {
    const c = tokens.colour;
    const font = `font-family:${tokens.value('--font-sans').replace(/"/g, "'")}`;
    const text = c('--color-brand');        // the outlook page's own text colour (outlooks.css)
    const soft = c('--color-brand-soft');   // its title, heading bars and quote bars
    return {
        page: `margin:0;padding:0;background-color:${c('--color-bg')};`,
        outer: `width:100%;background-color:${c('--color-bg')};`,
        card: `width:100%;max-width:${CARD_WIDTH}px;background-color:${c('--color-surface')};border:1px solid ${c('--color-border')};`,
        header: `padding:20px 28px;background-color:${c('--color-brand')};border-bottom:4px solid ${c('--color-accent')};${font};`,
        wordmark: `margin:0;font-size:22px;line-height:1.2;font-weight:600;color:${c('--color-on-brand')};`,
        strapline: `margin:4px 0 0 0;font-size:14px;line-height:1.4;color:${c('--color-on-brand-muted')};`,
        meta: `padding:16px 28px 0 28px;${font};font-size:14px;line-height:1.5;color:${c('--color-text-muted')};`,
        body: `padding:8px 28px 24px 28px;${font};font-size:16px;line-height:1.6;color:${text};`,
        footer: `padding:16px 28px 20px 28px;border-top:1px solid ${c('--color-border')};background-color:${c('--color-bg')};`
            + `${font};font-size:13px;line-height:1.5;color:${c('--color-text-muted')};`,
        footerLink: `color:${c('--color-accent-strong')};text-decoration:underline;`,
        h1: `margin:28px 0 16px 0;padding:0 0 10px 0;font-size:24px;line-height:1.3;font-weight:600;color:${text};`
            + `text-align:center;border-bottom:3px solid ${soft};`,
        h2: `margin:24px 0 12px 0;font-size:20px;line-height:1.3;font-weight:600;color:${soft};`,
        h3: `margin:24px 0 12px 0;padding:10px 14px;font-size:17px;line-height:1.4;font-weight:600;color:${text};`
            + `background-color:${c('--color-bg')};border-left:4px solid ${soft};`,
        h4: `margin:20px 0 8px 0;font-size:16px;line-height:1.4;font-weight:600;color:${text};`,
        h5: `margin:16px 0 8px 0;font-size:15px;line-height:1.4;font-weight:600;color:${text};`,
        h6: `margin:16px 0 8px 0;font-size:14px;line-height:1.4;font-weight:600;color:${text};`,
        p: 'margin:0 0 14px 0;',
        ul: 'margin:0 0 14px 0;padding-left:24px;',
        ol: 'margin:0 0 14px 0;padding-left:24px;',
        li: 'margin:0 0 6px 0;',
        blockquote: `margin:0 0 14px 0;padding:14px 18px 4px 18px;border-left:4px solid ${soft};background-color:${c('--color-bg')};`
            + `font-style:italic;color:${c('--color-text-muted')};`,
        hr: `margin:24px 0;border:0;border-top:1px solid ${c('--color-border')};height:0;`,
        a: `color:${c('--color-accent-strong')};text-decoration:underline;`,
        strong: `font-weight:600;color:${text};`,
        code: `font-family:${tokens.value('--font-mono').replace(/"/g, "'")};font-size:14px;`,
        pre: `margin:0 0 14px 0;padding:10px 14px;background-color:${c('--color-bg')};white-space:pre-wrap;`,
        img: 'display:block;margin:24px auto 0 auto;max-width:100%;height:auto;border:0;',
        table: `border-collapse:collapse;margin:0 0 14px 0;`,
        cell: `padding:6px 10px;border:1px solid ${c('--color-border')};text-align:left;`,
        risk: (name) => `padding:2px 4px;border:1px solid ${c(`--risk-${name}-ink`)};background-color:${c(`--risk-${name}-fill`)};`
            + `color:${c(`--risk-${name}-ink`)};font-weight:700;white-space:nowrap;`,
        confidence: (token) => `color:${c(token)};font-weight:700;`,
    };
}

// markdown-it token type -> the style it carries. Headings are styled by tag below.
const BLOCK_STYLES = {
    paragraph_open: 'p', bullet_list_open: 'ul', ordered_list_open: 'ol', list_item_open: 'li',
    blockquote_open: 'blockquote', hr: 'hr', code_block: 'pre', fence: 'pre',
    table_open: 'table', th_open: 'cell', td_open: 'cell',
};
const INLINE_STYLES = { link_open: 'a', strong_open: 'strong', code_inline: 'code', image: 'img' };

/**
 * Give every element its inline style, and every link and image an absolute address. A picture
 * of our own is added to `images` and shown from inside the message instead.
 */
function styleTokens(mdTokens, styles, origin, images) {
    for (const token of mdTokens) {
        if (token.type === 'heading_open') token.attrSet('style', styles[token.tag]);
        else if (BLOCK_STYLES[token.type]) token.attrSet('style', styles[BLOCK_STYLES[token.type]]);
        if (INLINE_STYLES[token.type]) token.attrSet('style', styles[INLINE_STYLES[token.type]]);

        for (const [attr, type] of [['href', 'link_open'], ['src', 'image']]) {
            if (token.type !== type) continue;
            const absolute = absoluteUrl(token.attrGet(attr) ?? '', origin);
            // An address that cannot be made absolute would be a dead link in a mailbox.
            if (!absolute) throw new Error(`the outlook has a link or image the email cannot address: ${token.attrGet(attr)}`);
            token.attrSet(attr, absolute);
            const picture = type === 'image' ? ownPicture(absolute, origin) : null;
            if (picture) {
                const { width, ...image } = picture;
                if (!images.some(({ cid }) => cid === image.cid)) images.push(image);
                token.attrSet('src', `cid:${image.cid}`);
                // Outlook for Windows ignores max-width and would draw it at its full size.
                token.attrSet('width', String(Math.min(width, BODY_WIDTH)));
            }
        }
        if (token.children) styleTokens(token.children, styles, origin, images);
    }
}

/**
 * Swap the classes highlightRiskWords writes for the same tokens' colours, inline. The spaces
 * inside a pill are there because Outlook for Windows ignores a span's padding.
 */
function inlineHighlights(html, styles) {
    return html
        .replace(/<span class="risk-indicator risk-([a-z]+)">([^<]*)<\/span>/g, (match, name, words) => {
            if (!RISK_TOKENS[name]) throw new Error(`no colour for the risk class risk-${name}`);
            return `<span style="${styles.risk(RISK_TOKENS[name])}">&nbsp;${words}&nbsp;</span>`;
        })
        .replace(/<span class="outlook-confidence outlook-confidence-([a-z]+)">/g, (match, name) => {
            if (!CONFIDENCE_TOKENS[name]) throw new Error(`no colour for the confidence class ${name}`);
            return `<span style="${styles.confidence(CONFIDENCE_TOKENS[name])}">`;
        });
}

/** The markdown as plain text: images dropped, links written out, markup characters removed. */
function markdownToText(markdown, origin) {
    return markdown
        .replace(/\r\n/g, '\n')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (match, label, href) => {
            const absolute = absoluteUrl(href, origin);
            return absolute ? `${label} (${absolute})` : label;
        })
        .split('\n')
        .map((line) => {
            if (/^\s*([-_*])\1{2,}\s*$/.test(line)) return '----';
            return line
                .replace(/^#{1,6}\s+/, '')
                .replace(/^>\s?/, '')
                .replace(/\*\*([^*]+)\*\*/g, '$1')
                .replace(/__([^_]+)__/g, '$1')
                .replace(/\s+$/, '');
        })
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * Build the email for one outlook.
 *
 * @param filename  the outlook's name, outlook_YYYYMMDD_HHMM.md (Mountain time)
 * @param markdown  the file's text
 * @param siteUrl   the site the links point at, e.g. https://www.basinwx.com
 * @param tokens    optional: what loadThemeTokens() returns (read from tokens.css if left out)
 * @param year      optional: the copyright year (this year if left out)
 * @returns {Promise<{ kind: string, subject: string, html: string, text: string, images: object[] }>}
 *          kind is outlookKind()'s: only an 'official' outlook may be sent. images are the
 *          pictures html shows as "cid:<cid>": { cid, filename, contentType, content }, where
 *          content is a Buffer, to attach inline.
 */
export async function renderOutlookEmail({ filename, markdown, siteUrl, tokens = loadThemeTokens(), year } = {}) {
    const info = describeOutlook(filename);
    if (!info) throw new Error(`${filename} is not an outlook's filename`);
    if (typeof markdown !== 'string' || markdown.trim() === '') throw new Error('the outlook is empty');
    const origin = siteOrigin(siteUrl);
    const styles = buildStyles(tokens);

    // Loaded here, not at the top: the server must start (and say what is missing) on a box
    // where `npm install` has not yet brought the package in.
    let MarkdownIt;
    try {
        ({ default: MarkdownIt } = await import('markdown-it'));
    } catch {
        throw new Error('markdown-it is not installed: run npm install');
    }
    const md = new MarkdownIt({ html: false, linkify: true, typographer: true });
    const mdTokens = md.parse(markdown, {});
    const images = [];
    styleTokens(mdTokens, styles, origin, images);
    const body = inlineHighlights(highlightRiskWords(md.renderer.render(mdTokens, md.options, {})), styles);

    const subject = outlookEmailSubject(filename, markdown);
    const webUrl = `${origin}${OUTLOOKS_PAGE}?file=${encodeURIComponent(filename)}`;
    const issued = `Issued ${info.date}, ${info.time} · ${info.season} season`;
    const caveat = PAGE_CAVEATS[OUTLOOKS_PAGE];
    const copyright = copyrightLine(year);

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(subject)}</title>
</head>
<body style="${styles.page}">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="${styles.outer}">
<tr><td align="center" style="padding:24px 12px;">
<!--[if mso]><table role="presentation" width="${CARD_WIDTH}" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="${styles.card}">
<tr><td style="${styles.header}">
<p style="${styles.wordmark}">BasinWx</p>
<p style="${styles.strapline}">Ozone outlook from the Bingham Research Center</p>
</td></tr>
<tr><td style="${styles.meta}">${escapeHtml(issued)}</td></tr>
<tr><td style="${styles.body}">
${body}</td></tr>
<tr><td style="${styles.footer}">
<p style="margin:0 0 8px 0;"><a href="${escapeHtml(webUrl)}" style="${styles.footerLink}">Read this outlook on BasinWx</a></p>
<p style="margin:0 0 8px 0;">${escapeHtml(caveat)}</p>
<p style="margin:0;">${escapeHtml(copyright)}</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>
`;

    const text = [
        'BasinWx ozone outlook',
        issued,
        '',
        markdownToText(markdown, origin),
        '',
        '----',
        `Read this outlook on BasinWx: ${webUrl}`,
        caveat,
        copyright,
        '',
    ].join('\n');

    return { kind: outlookKind(markdown), subject, html, text, images };
}

/** The message's HTML with its pictures written in, to look at in a browser. */
export function previewHtml({ html, images }) {
    return images.reduce((page, { cid, contentType, content }) => page
        .replaceAll(`src="cid:${cid}"`, `src="data:${contentType};base64,${content.toString('base64')}"`), html);
}
