import { describe, expect, test } from '@jest/globals';
import path from 'path';

import { resolveRoadStudyConfig } from '../roadStudyConfig.js';

const defaultDataDir = path.resolve('data/road-study');

function approvedProductionEnvironment(overrides = {}) {
    return {
        NODE_ENV: 'production',
        ROAD_STUDY_SESSION_SECRET: 's'.repeat(48),
        ROAD_STUDY_PROFESSIONAL_CODE: 'p'.repeat(48),
        ROAD_STUDY_CONSENT_VERSION: 'approved-protocol-v1',
        ROAD_STUDY_CONSENT_TEXT: 'Approved consent text.',
        ROAD_STUDY_RETENTION_TEXT: 'Approved retention text.',
        ROAD_STUDY_ATTRIBUTION_TEXT: 'Approved attribution text.',
        ROAD_STUDY_DATA_DIR: '/srv/basinwx-data/road-study',
        ...overrides
    };
}

describe('resolveRoadStudyConfig', () => {
    test('uses safe local defaults outside production', () => {
        const config = resolveRoadStudyConfig({ env: {}, defaultDataDir });

        expect(config.enabled).toBe(true);
        expect(config.dataDir).toBe(defaultDataDir);
        expect(config.consentVersion).toMatch(/^pending-/);
        expect(config.sessionSecret).toBeTruthy();
    });

    test('enables production only when every launch gate is configured', () => {
        const config = resolveRoadStudyConfig({
            env: approvedProductionEnvironment(),
            defaultDataDir
        });

        expect(config.enabled).toBe(true);
        expect(config.missingRequirements).toEqual([]);
        expect(config.dataDir).toBe('/srv/basinwx-data/road-study');
    });

    test('keeps production disabled when approvals and secrets are absent', () => {
        const config = resolveRoadStudyConfig({
            env: { NODE_ENV: 'production' },
            defaultDataDir
        });

        expect(config.enabled).toBe(false);
        expect(config.missingRequirements).toEqual(expect.arrayContaining([
            'ROAD_STUDY_SESSION_SECRET (32+ characters)',
            'ROAD_STUDY_PROFESSIONAL_CODE (32+ characters)',
            'approved ROAD_STUDY_CONSENT_VERSION',
            'ROAD_STUDY_CONSENT_TEXT',
            'ROAD_STUDY_RETENTION_TEXT',
            'ROAD_STUDY_ATTRIBUTION_TEXT',
            'absolute ROAD_STUDY_DATA_DIR'
        ]));
    });

    test('rejects a relative production data directory', () => {
        const config = resolveRoadStudyConfig({
            env: approvedProductionEnvironment({
                ROAD_STUDY_DATA_DIR: 'data/road-study'
            }),
            defaultDataDir
        });

        expect(config.enabled).toBe(false);
        expect(config.missingRequirements).toContain('absolute ROAD_STUDY_DATA_DIR');
    });
});
