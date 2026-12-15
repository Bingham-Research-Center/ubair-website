// server/generateOutlooksList.js
// This script scans the outlooks directory and generates a JSON index file
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { describeOutlook, OUTLOOK_FILE_RE } from '../public/js/outlookSeasons.js';
import { TEMP_PREFIX, TEMP_SUFFIX } from './uploadIndex.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_OUTLOOKS_DIR = path.join(__dirname, '../public/api/static/outlooks');

// Only issued outlooks count. Anything else in the folder (a draft, an image) must
// never reach the list: index 0 is shown as "the latest outlook".
// The filename's HHMM is Mountain time; public/js/outlookSeasons.js turns it into the true
// instant, so `date` is right for working out an outlook's age wherever the server runs.

// Two callers rebuild the list: the five-minute timer and the upload route, the moment an
// outlook is accepted. Rebuilds of one directory run one after another, in the order they were
// asked for, so a scan made before an upload can never be written after the scan made for it
// and hide the new outlook until the next timer.
const queues = new Map();

/** Scan `outlooksDir`, write its outlooks_list.json, and return the list (newest first). */
export function generateOutlooksList(outlooksDir = DEFAULT_OUTLOOKS_DIR) {
    const key = path.resolve(outlooksDir);
    const run = (queues.get(key) ?? Promise.resolve()).then(() => rebuild(outlooksDir));
    queues.set(key, run);
    // rebuild() never rejects, so `run` is safe to chain on. The entry goes once nothing waits.
    run.then(() => {
        if (queues.get(key) === run) queues.delete(key);
    });
    return run;
}

async function rebuild(outlooksDir) {
    try {
        // Ensure directory exists
        try {
            await fs.access(outlooksDir);
        } catch (error) {
            await fs.mkdir(outlooksDir, { recursive: true });
            console.log('Created outlooks directory');
        }

        const files = await fs.readdir(outlooksDir);

        const outlooks = files
            .filter(file => OUTLOOK_FILE_RE.test(file))
            .map(filename => {
                const { issued, season } = describeOutlook(filename);
                // Shown as "Issued …" on the homepage, in Mountain time.
                const formattedDate = issued.toLocaleString('en-US', {
                    timeZone: 'America/Denver',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                    hour12: true
                });
                return { filename, date: issued.toISOString(), formattedDate, season };
            })
            .sort((a, b) => new Date(b.date) - new Date(a.date)); // Sort newest first

        // Written whole under a temporary name, then renamed over the list: a page reads the
        // old list or the new one, never an empty or half-written file. The name is the upload
        // route's kind of dot-name, which is not served, listed or counted, and is swept up
        // if this process dies between the two steps.
        const target = path.join(outlooksDir, 'outlooks_list.json');
        const tmpPath = path.join(outlooksDir, `${TEMP_PREFIX}${process.pid}-${crypto.randomBytes(6).toString('hex')}${TEMP_SUFFIX}`);
        try {
            await fs.writeFile(tmpPath, JSON.stringify(outlooks, null, 2));
            await fs.rename(tmpPath, target);
        } catch (error) {
            await fs.rm(tmpPath, { force: true });
            throw error;
        }

        return outlooks;
    } catch (error) {
        console.error('Error generating outlooks list:', error);
        return [];
    }
}

// Run this script directly if called from command line
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    generateOutlooksList()
        .then(outlooks => console.log(`Generated outlooks list with ${outlooks.length} entries`))
        .catch(console.error);
}
