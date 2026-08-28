#!/usr/bin/env node
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { backup } from 'node:sqlite';

import { RoadStudyStore } from '../server/roadStudyStore.js';

function option(name) {
    const index = process.argv.indexOf(`--${name}`);
    return index >= 0 ? process.argv[index + 1] : null;
}

function csvCell(value) {
    if (value === null || value === undefined) return '';
    const text = String(value);
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(rows, output) {
    const columns = rows.length
        ? Object.keys(rows[0])
        : [
            'study_id', 'participant_id', 'cohort', 'experience', 'consent_version',
            'assignment_id', 'image_id', 'position', 'is_repeat',
            'repeat_of_assignment_id', 'label_class', 'unable_reason',
            'assigned_at_utc', 'voted_at_utc'
        ];
    const lines = [
        columns.join(','),
        ...rows.map(row => columns.map(column => csvCell(row[column])).join(','))
    ];
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, `${lines.join('\n')}\n`, { mode: 0o600 });
    fs.chmodSync(path.resolve(output), 0o600);
}

async function main() {
    const command = process.argv[2];
    const dataDir = option('data-dir') || process.env.ROAD_STUDY_DATA_DIR || 'data/road-study';
    const store = new RoadStudyStore({
        dataDir,
        sessionSecret: process.env.ROAD_STUDY_SESSION_SECRET || 'admin-command-only'
    });
    try {
        if (command === 'import') {
            const bundle = option('bundle');
            if (!bundle) throw new Error('import requires --bundle');
            console.log(JSON.stringify(store.importBundle(bundle), null, 2));
            return;
        }
        if (command === 'activate') {
            const studyId = option('study-id');
            if (!studyId) throw new Error('activate requires --study-id');
            if (!process.argv.includes('--approvals-confirmed')) {
                throw new Error(
                    'activate requires --approvals-confirmed after image-rights and '
                    + 'human-subjects launch gates are satisfied'
                );
            }
            store.activateStudy(studyId);
            console.log(JSON.stringify({ activated: studyId }, null, 2));
            return;
        }
        if (command === 'close') {
            const studyId = option('study-id');
            if (!studyId) throw new Error('close requires --study-id');
            store.closeStudy(studyId);
            console.log(JSON.stringify({ closed: studyId }, null, 2));
            return;
        }
        if (command === 'export') {
            const studyId = option('study-id');
            const output = option('output');
            if (!studyId || !output) {
                throw new Error('export requires --study-id and --output');
            }
            const rows = store.exportVotes(studyId);
            writeCsv(rows, output);
            console.log(JSON.stringify({ studyId, votes: rows.length, output }, null, 2));
            return;
        }
        if (command === 'backup') {
            const output = option('output');
            if (!output) throw new Error('backup requires --output');
            fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
            await backup(store.db, path.resolve(output));
            fs.chmodSync(output, 0o600);
            console.log(JSON.stringify({ backup: path.resolve(output) }, null, 2));
            return;
        }
        throw new Error(
            'Usage: road-study-admin.js <import|activate|close|export|backup> [options]'
        );
    } finally {
        store.close();
    }
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
