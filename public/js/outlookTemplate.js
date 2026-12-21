// The forecasters' ozone outlook: the one template, and the one check an outlook must pass.
//
// Shared by scripts/new-outlook.cjs (which writes the draft and checks it before it is sent),
// by the upload route (which refuses a malformed outlook with every reason listed) and by the
// tests, so the three cannot disagree. Until 2.0.0 the template lived twice, in the script and
// in a looser copy beside the outlooks, and an uploaded outlook was checked for nothing.
//
// Pure functions: no file, network or DOM access, so this loads in Node and in a browser.

import { parseOutlookFilename, mountainToDate } from './outlookSeasons.js';

const TIME_ZONE = 'America/Denver';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];

/** The three windows an outlook covers, as [first day, last day]. */
export const DAY_BLOCKS = Object.freeze([[1, 5], [6, 10], [11, 15]]);

export const RISK_PHRASE = 'RISK OF ELEVATED OZONE';
export const RISK_WORDS = Object.freeze(['NO', 'LOW', 'SOME', 'MODERATE', 'HIGH']);
export const CONFIDENCE_WORDS = Object.freeze(['LOW', 'MEDIUM', 'MODERATE', 'HIGH']);

/** The only lines that state a risk or a confidence: capitals, on a line of their own. */
export const VALID_RISK = Object.freeze(RISK_WORDS.map((word) => `${word} ${RISK_PHRASE}`));
export const VALID_CONFIDENCE = Object.freeze(CONFIDENCE_WORDS.map((word) => `${word} CONFIDENCE`));

/**
 * The two kinds of outlook, as the title line names them. An Official Outlook is the full
 * issue, and is emailed by the forecaster from CHPC. An Interim Update is the same
 * template, issued between full outlooks for the website only: it replaces the current outlook
 * on the pages and the homepage tile, and is never emailed. outlookKind() reads which one a
 * file is.
 */
export const OUTLOOK_KINDS = Object.freeze({ official: 'Official Outlook', interim: 'Interim Update' });

/** An outlook is a page of prose; anything near this size is not one. */
export const MAX_OUTLOOK_BYTES = 500 * 1024;

// A filename may run this far ahead of the clock: forecasters stamp an outlook with the time
// they mean to issue it, often later the same day. A wrong day, month or year is further out
// than this, and would sit at the top of the list as "Latest" for as long as the mistake lasted.
const FUTURE_SLACK_MS = 24 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');

/** { year, month (1–12), day, hour, minute } on the Mountain wall clock, wherever this runs. */
export function mountainNowParts(now = new Date()) {
    const parts = {};
    for (const { type, value } of new Intl.DateTimeFormat('en-US', {
        timeZone: TIME_ZONE, hourCycle: 'h23',
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'
    }).formatToParts(now)) {
        if (type !== 'literal') parts[type] = Number(value);
    }
    return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute };
}

/** "20260306_1300", the stamp both the draft and the issued outlook carry in their names. */
export function outlookStamp({ year, month, day, hour, minute }) {
    return `${year}${pad(month)}${pad(day)}_${pad(hour)}${pad(minute)}`;
}

export const draftFilename = (parts) => `draft_${outlookStamp(parts)}.md`;
export const outlookFilename = (parts) => `outlook_${outlookStamp(parts)}.md`;

/** True for parts that name a real minute of a real day. */
function isRealTime({ year, month, day, hour, minute }) {
    if (![year, month, day, hour, minute].every(Number.isInteger)) return false;
    if (hour > 23 || minute > 59) return false;
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** "1.00pm Mountain Time, 6 March 2026", as the Issued line is written. */
export function issuedLine({ year, month, day, hour, minute }) {
    const h12 = hour % 12 || 12;
    return `${h12}.${pad(minute)}${hour < 12 ? 'am' : 'pm'} Mountain Time, ${day} ${MONTHS_FULL[month - 1]} ${year}`;
}

/**
 * A fresh draft for an outlook issued at `parts` (Mountain time), with its three windows dated
 * and a [PLACEHOLDER] wherever the forecaster writes. validateOutlook refuses it until every
 * placeholder is gone.
 */
export function buildOutlookDraft(parts, { kind = 'official' } = {}) {
    if (!isRealTime(parts)) throw new Error('buildOutlookDraft needs a real Mountain date and time');
    if (!Object.hasOwn(OUTLOOK_KINDS, kind)) throw new Error(`Unknown outlook kind: ${kind}`);
    const { year, month, day } = parts;
    // Calendar arithmetic in UTC, so the machine's own time zone never moves a date.
    const dayLabel = (offset) => {
        const date = new Date(Date.UTC(year, month - 1, day + offset));
        return `${DAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
    };

    const sections = DAY_BLOCKS.map(([from, to]) => `
### Day ${from}–${to} (${dayLabel(from - 1)} -- ${dayLabel(to - 1)}):
[NO/LOW/SOME/MODERATE/HIGH] ${RISK_PHRASE}

[LOW/MEDIUM/HIGH] CONFIDENCE

[DISCUSSION]
`).join('');

    return `## Uintah Basin Winter Ozone: **${OUTLOOK_KINDS[kind]}**
### **Two-Week Overview**: [SUMMARY]
Issued: ${issuedLine(parts)}
${sections}
----

### Extended discussion

- [EXTENDED DISCUSSION]

----

#### Forecasters: [NAMES]

# Further Resources
#### How to reduce emissions
> The Utah Petroleum Association has prepared a great summary of actions that can be taken to reduce emissions, which [you can find here](https://www.usu.edu/binghamresearch/images/latchthehatch.jpg).

#### Resources from **Bingham Research Center**
> If you would like additional information about Uinta Basin air quality, please [contact us](https://www.usu.edu/binghamresearch/contact-us). We have produced a [short fact sheet about ozone in the Uinta Basin](https://www.usu.edu/binghamresearch/files/2-pagehandoutUBairquality.pdf), and you can view [real-time air quality data for the entire Basin here](http://ubair.usu.edu/index.html) and our new [BasinWx forecast website here](https://www.basinwx.com). Finally, [our research group's website](https://www.usu.edu/binghamresearch) has a large number of reports, papers, and other resources to help you understand the issue.

![Bingham Research Center, Utah State University](/api/static/outlooks/BRS_01_UStateLeft_Navy.png)
`;
}

/**
 * 'interim' when the outlook's title (its first heading) says "Interim Update", in any case;
 * otherwise 'official'. Only the title is read, so a discussion that mentions an interim
 * update changes nothing, and outlooks written before the two kinds existed are 'official'.
 * The outlook mailer sends only an 'official' outlook.
 */
export function outlookKind(markdown) {
    const title = String(markdown ?? '').split(/\r?\n/).find((line) => /^#{1,6}\s/.test(line)) ?? '';
    return /\binterim\s+update\b/i.test(title) ? 'interim' : 'official';
}

/**
 * The risk word under an outlook's "Day 1–5" or "Day 6–10" heading, or null.
 *
 * The template puts a line "NO|LOW|SOME|MODERATE|HIGH RISK OF ELEVATED OZONE" under each
 * "### Day a–b (...)" heading. Nothing else in the file is read. The homepage's ozone tile
 * (server/statusLights.js) reads the outlook through this.
 */
export function outlookRisk(markdown, from, to) {
    const heading = new RegExp(`^[^\\n]*Day\\s*${from}\\s*[–-]\\s*${to}\\b`, 'i');
    const section = String(markdown ?? '').split(/^###\s/m).find((part) => heading.test(part));
    const match = section?.match(/\b(NO|LOW|SOME|MODERATE|MEDIUM|HIGH)\s+RISK\b/i);
    if (!match) return null;
    const word = match[1].toUpperCase();
    return word === 'MEDIUM' ? 'MODERATE' : word;
}

// A placeholder is capitals in square brackets, as buildOutlookDraft writes them. One followed
// by "(" is a link, "[NWS](https://…)", and is the forecaster's own text.
const PLACEHOLDER_RE = /\[[A-Z/ ]{3,}\](?!\()/g;
const HAS_PLACEHOLDER_RE = /\[[A-Z/ ]{3,}\](?!\()/;

// Raw HTML: anything that could open a tag, a comment or a declaration, which is "<" or "</"
// then a letter, "<!" or "<?". It is refused whether or not it is ever closed. Looking for the
// closing bracket is what a pattern gets wrong: alt="<" inside a tag hid the whole tag from
// the first version of this check, and a browser finishes an unclosed tag by itself.
// The two Markdown autolinks, "<https://…>" and "<name@example.org>", are the only exceptions.
// "< 5 ppb" is prose and is never matched: a less-than sign needs the space after it.
const HTML_OPENER_RE = /<(?:\/?[A-Za-z]|[!?])/g;
// Sticky patterns, tried only at the "<" in hand.
const AUTOLINK_RE = /<(?:https?:\/\/[^\s<>]+|mailto:[^\s<>]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)>/iy;
const TAG_SNIPPET_RE = /<[^>\n]*>?/y;

/** The first piece of raw HTML in the text, for the error message, or null. */
function rawHtmlIn(markdown) {
    for (const { index } of markdown.matchAll(HTML_OPENER_RE)) {
        AUTOLINK_RE.lastIndex = index;
        if (AUTOLINK_RE.test(markdown)) continue;
        TAG_SNIPPET_RE.lastIndex = index;
        return TAG_SNIPPET_RE.exec(markdown)[0];
    }
    return null;
}

// A code fence. An outlook is prose: inside a fence the pages show headings and labels as code,
// while this check and the ozone tile would still read them as an outlook.
const CODE_FENCE_RE = /^ {0,3}(?:`{3,}|~{3,})/m;

// A line that is meant as the risk or the confidence label but is not written as one. It
// declares and says nothing else: the phrase alone or with one word before it, in any case
// and under any Markdown emphasis ("**Low risk of elevated ozone.**"), or any line in capitals
// that holds it ("VERY HIGH RISK OF ELEVATED OZONE"). A sentence is prose, however short:
// "There is no risk of elevated ozone." and "We have high confidence." are left alone.
// The marks are stripped by walking in from each end. A pattern that strips the end
// ("[marks]+$") is tried at every run of marks in the line, and took seconds on a long one.
const MARKS_BEFORE = ' \t*_#>`~-';
const MARKS_AFTER = ' \t*_`~.:!';
function labelAttempt(line, phrase) {
    let start = 0;
    let end = line.length;
    while (start < end && MARKS_BEFORE.includes(line[start])) start += 1;
    while (end > start && MARKS_AFTER.includes(line[end - 1])) end -= 1;
    const bare = line.slice(start, end);
    const capitals = /[A-Z]/.test(bare) && !/[a-z]/.test(bare);
    return new RegExp(capitals ? `\\b${phrase}\\b` : `^(?:\\S+\\s+)?${phrase}$`, 'i').test(bare);
}

const HEADING_RE = /^#{1,6}\s/;
// "\s*\S", not "\s*.+": two patterns in a row that both take spaces are tried every way a
// long run of spaces can be shared between them.
const ISSUED_RE = /^Issued:\s*\S.*Mountain Time/im;
// The Issued line in the template's own form: "1.00pm Mountain Time, 6 March 2026".
const ISSUED_PARTS_RE = /^Issued:\s*(\d{1,2})[.:](\d{2})\s*(am|pm)\s+Mountain Time,\s*(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})\b/im;

const quote = (line) => `"${line.length > 60 ? `${line.slice(0, 57)}...` : line}"`;
const blockName = ([from, to]) => `Day ${from}–${to}`;

/** The lines under the "### Day a–b" heading, up to the next heading of any level. */
function blockSections(lines, [from, to]) {
    // "### " with its space, as Markdown, HEADING_RE below and the ozone tile all require.
    // "###Day 1–5" is a line of text to all three; counted as a heading here, it started a
    // section that nothing ended, and thousands of them took seconds to refuse.
    const heading = new RegExp(`^###\\s+Day\\s*${from}\\s*[–-]\\s*${to}\\b`);
    const sections = [];
    lines.forEach((line, index) => {
        if (!heading.test(line)) return;
        let end = index + 1;
        while (end < lines.length && !HEADING_RE.test(lines[end])) end += 1;
        sections.push(lines.slice(index + 1, end).map((text) => text.trim()));
    });
    return sections;
}

/** What an Issued line written in the template's form says, as Mountain parts, or null. */
function parseIssuedLine(markdown) {
    const match = ISSUED_PARTS_RE.exec(markdown);
    if (!match) return null;
    const month = MONTHS.findIndex((name) => name.toLowerCase() === match[5].toLowerCase()) + 1;
    if (!month) return null;
    const hour12 = Number(match[1]);
    if (hour12 < 1 || hour12 > 12) return null;
    const hour = (hour12 % 12) + (match[3].toLowerCase() === 'pm' ? 12 : 0);
    return { year: Number(match[6]), month, day: Number(match[4]), hour, minute: Number(match[2]) };
}

/**
 * Check an outlook's markdown against the template.
 *
 * @param markdown  the file's text
 * @param filename  optional: the name it is issued under (outlook_YYYYMMDD_HHMM.md). With it,
 *                  the name is checked too, and the Issued line must agree with it.
 * @param now       optional, with filename: epoch ms, to refuse a name stamped in the future
 * @returns {{ ok: boolean, errors: string[], warnings: string[] }}  every problem at once;
 *          warnings never make `ok` false
 */
export function validateOutlook(markdown, { filename, now } = {}) {
    const errors = [];
    const warnings = [];
    const done = () => ({ ok: errors.length === 0, errors, warnings });

    if (typeof markdown !== 'string' || markdown.trim() === '') {
        errors.push('The outlook is empty');
        return done();
    }
    if (new TextEncoder().encode(markdown).length > MAX_OUTLOOK_BYTES) {
        errors.push(`The outlook is larger than ${MAX_OUTLOOK_BYTES / 1024} KB`);
        return done();
    }
    if (markdown.includes('�')) {
        errors.push('The file is not valid UTF-8 text (it holds a character that could not be decoded)');
    }

    // The name, when one is given.
    let named = null;
    if (filename !== undefined) {
        named = parseOutlookFilename(filename);
        if (!named || !isRealTime(named)) {
            named = null;
            errors.push(`The filename must be outlook_YYYYMMDD_HHMM.md, a real date and time in Mountain time (got ${quote(String(filename))})`);
        } else if (Number.isFinite(now) && mountainToDate(named).getTime() - now > FUTURE_SLACK_MS) {
            errors.push(`The filename is stamped more than a day ahead (${issuedLine(named)})`);
        }
    }

    for (const placeholder of new Set(markdown.match(PLACEHOLDER_RE) ?? [])) {
        errors.push(`Unfilled placeholder: ${placeholder}`);
    }

    if (CODE_FENCE_RE.test(markdown)) {
        errors.push('A code fence (``` or ~~~) is not allowed: the pages would show everything inside it as code');
    }

    const rawHtml = rawHtmlIn(markdown);
    if (rawHtml !== null) {
        errors.push(`Raw HTML is not allowed (found ${quote(rawHtml)}): write Markdown, and put a space after a "<" that means "less than"`);
    }

    if (!ISSUED_RE.test(markdown)) {
        errors.push('Missing or malformed "Issued:" line (for example "Issued: 1.00pm Mountain Time, 6 March 2026")');
    } else if (named) {
        const said = parseIssuedLine(markdown);
        if (!said) {
            warnings.push('The "Issued:" line is not in the usual form, so it was not compared with the filename');
        } else if (outlookStamp(said) !== outlookStamp(named)) {
            errors.push(`The "Issued:" line says ${issuedLine(said)}, but the filename says ${issuedLine(named)}`);
        }
    }

    const lines = markdown.split(/\r?\n/);
    for (const block of DAY_BLOCKS) {
        const name = blockName(block);
        const sections = blockSections(lines, block);
        if (sections.length === 0) {
            errors.push(`${name}: no "### ${name} (...)" heading`);
            continue;
        }
        if (sections.length > 1) {
            errors.push(`${name}: ${sections.length} headings; an outlook has one`);
            continue;
        }
        const section = sections[0];

        // A line that only declares a risk is meant as the risk line (labelAttempt); a sentence
        // that happens to say "risk of elevated ozone" is prose and is left alone.
        // A line still holding its placeholder is reported once, as a placeholder.
        const unfilled = (line) => HAS_PLACEHOLDER_RE.test(line);
        const riskLines = section.filter((line) => VALID_RISK.includes(line));
        const riskTries = section.filter((line) => labelAttempt(line, RISK_PHRASE)
            && !VALID_RISK.includes(line) && !unfilled(line));
        const riskUnfilled = section.some((line) => /RISK OF ELEVATED OZONE/i.test(line) && unfilled(line));
        for (const line of riskTries) {
            errors.push(`${name}: ${quote(line)} is not a risk line. Write one of: ${VALID_RISK.join(' | ')}`);
        }
        if (riskLines.length === 0 && riskTries.length === 0) {
            if (!riskUnfilled) {
                errors.push(`${name}: no risk line. Write one of, in capitals on a line of its own: ${VALID_RISK.join(' | ')}`);
            }
        } else if (riskLines.length > 1) {
            errors.push(`${name}: ${riskLines.length} risk lines; a window has one`);
        } else if (riskLines.length === 1 && riskTries.length === 0) {
            // The ozone tile reads the first "<word> RISK" under the heading. It must be this line.
            const read = outlookRisk(markdown, block[0], block[1]);
            if (read === null) {
                errors.push(`${name}: the risk line cannot be found under its heading; keep "${name}" out of every other heading`);
            } else if (read !== riskLines[0].split(' ')[0]) {
                errors.push(`${name}: put the risk line directly under the heading; the text before it already says "${read} risk"`);
            }
        }

        const confidenceLines = section.filter((line) => VALID_CONFIDENCE.includes(line));
        const confidenceTries = section.filter((line) => labelAttempt(line, 'CONFIDENCE')
            && !VALID_CONFIDENCE.includes(line) && !unfilled(line));
        const confidenceUnfilled = section.some((line) => /CONFIDENCE\W*$/i.test(line) && unfilled(line));
        for (const line of confidenceTries) {
            errors.push(`${name}: ${quote(line)} is not a confidence line. Write one of: ${VALID_CONFIDENCE.join(' | ')}`);
        }
        if (confidenceLines.length === 0 && confidenceTries.length === 0) {
            if (!confidenceUnfilled) {
                errors.push(`${name}: no confidence line. Write one of, in capitals on a line of its own: ${VALID_CONFIDENCE.join(' | ')}`);
            }
        } else if (confidenceLines.length > 1) {
            errors.push(`${name}: ${confidenceLines.length} confidence lines; a window has one`);
        }
    }

    if (!/Forecasters:/i.test(markdown)) {
        warnings.push('No "Forecasters:" line');
    }

    return done();
}
