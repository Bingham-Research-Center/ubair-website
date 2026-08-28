import path from 'path';

const DEVELOPMENT_NOTICE = {
    consentText: (
        'I am at least 18, understand participation is voluntary, and consent to '
        + 'anonymous responses being analyzed for this project.'
    ),
    retentionText: (
        'A random browser session is used only to resume the study and limit duplicates.'
    ),
    attributionText: (
        'Archived transportation-camera imagery; final attribution pending approval.'
    )
};

function value(env, name) {
    return typeof env[name] === 'string' ? env[name].trim() : '';
}

export function resolveRoadStudyConfig({ env = process.env, defaultDataDir }) {
    if (!defaultDataDir) throw new Error('defaultDataDir is required');

    const production = env.NODE_ENV === 'production';
    const configuredDataDir = value(env, 'ROAD_STUDY_DATA_DIR');
    const sessionSecret = value(env, 'ROAD_STUDY_SESSION_SECRET')
        || (production ? '' : 'development-road-study-secret');
    const professionalCode = value(env, 'ROAD_STUDY_PROFESSIONAL_CODE');
    const consentVersion = value(env, 'ROAD_STUDY_CONSENT_VERSION')
        || 'pending-review-v1';
    const consentText = value(env, 'ROAD_STUDY_CONSENT_TEXT')
        || DEVELOPMENT_NOTICE.consentText;
    const retentionText = value(env, 'ROAD_STUDY_RETENTION_TEXT')
        || DEVELOPMENT_NOTICE.retentionText;
    const attributionText = value(env, 'ROAD_STUDY_ATTRIBUTION_TEXT')
        || DEVELOPMENT_NOTICE.attributionText;
    const dataDir = configuredDataDir || path.resolve(defaultDataDir);

    const missingRequirements = [];
    if (production) {
        if (sessionSecret.length < 32) {
            missingRequirements.push('ROAD_STUDY_SESSION_SECRET (32+ characters)');
        }
        if (professionalCode.length < 32) {
            missingRequirements.push('ROAD_STUDY_PROFESSIONAL_CODE (32+ characters)');
        }
        if (!value(env, 'ROAD_STUDY_CONSENT_VERSION')
            || consentVersion.startsWith('pending-')) {
            missingRequirements.push('approved ROAD_STUDY_CONSENT_VERSION');
        }
        for (const name of [
            'ROAD_STUDY_CONSENT_TEXT',
            'ROAD_STUDY_RETENTION_TEXT',
            'ROAD_STUDY_ATTRIBUTION_TEXT'
        ]) {
            if (!value(env, name)) missingRequirements.push(name);
        }
        if (!configuredDataDir || !path.isAbsolute(configuredDataDir)) {
            missingRequirements.push('absolute ROAD_STUDY_DATA_DIR');
        }
    }

    return {
        enabled: !production || missingRequirements.length === 0,
        missingRequirements,
        sessionSecret,
        professionalCode,
        consentVersion,
        consentText,
        retentionText,
        attributionText,
        dataDir
    };
}
