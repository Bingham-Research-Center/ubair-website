const elements = {};
let config = null;
let currentSession = null;
let selected = null;
let professionalInvite = '';
let imageReady = false;
let imageLoadAttempt = 0;

function show(section) {
    ['loading', 'intro', 'review', 'complete', 'error'].forEach(name => {
        elements[name].hidden = name !== section;
    });
}

async function request(url, options = {}) {
    const response = await fetch(url, {
        credentials: 'same-origin',
        ...options,
        headers: {
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers
        }
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(payload.error || `Request failed (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return payload;
}

function renderRubric() {
    elements.rubric.replaceChildren();
    elements.classButtons.replaceChildren();
    for (const roadClass of config.taxonomy.classes) {
        const item = document.createElement('article');
        item.className = 'rubric-item';
        const title = document.createElement('h3');
        title.textContent = roadClass.title;
        const description = document.createElement('p');
        description.textContent = roadClass.description;
        item.append(title, description);
        elements.rubric.append(item);

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'class-choice';
        button.dataset.labelClass = roadClass.id;
        button.setAttribute('aria-pressed', 'false');
        button.textContent = roadClass.title;
        button.addEventListener('click', () => choose({
            labelClass: roadClass.id,
            title: roadClass.title
        }));
        elements.classButtons.append(button);
    }
}

function choose(value) {
    if (!imageReady) return;
    selected = value;
    document.querySelectorAll('.class-choice').forEach(button => {
        button.setAttribute(
            'aria-pressed',
            String(button.dataset.labelClass === value.labelClass)
        );
    });
    elements.selectionSummary.textContent = value.title;
    elements.submit.disabled = false;
}

function renderSession(payload) {
    currentSession = payload;
    if (payload.completed || !payload.assignment) {
        elements.continueStudy.hidden = !payload.continuationAvailable;
        show('complete');
        return;
    }
    selected = null;
    imageReady = false;
    elements.submit.disabled = true;
    elements.selectionSummary.textContent = 'Loading image…';
    document.querySelectorAll('.class-choice').forEach(button => {
        button.setAttribute('aria-pressed', 'false');
        button.disabled = true;
    });
    elements.chooseUnable.disabled = true;
    elements.unableReason.disabled = true;
    const displayNumber = payload.progress.completed + 1;
    elements.progressLabel.textContent =
        `Image ${displayNumber} of ${payload.progress.total}`;
    elements.progress.max = payload.progress.total;
    elements.progress.value = payload.progress.completed;
    elements.image.hidden = true;
    imageLoadAttempt += 1;
    elements.image.src = `${payload.assignment.imageUrl}?attempt=${imageLoadAttempt}`;
    show('review');
}

function showError(message) {
    elements.errorMessage.textContent = message;
    show('error');
}

async function initialize() {
    show('loading');
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const fragmentInvite = fragment.get('professional');
    if (fragmentInvite) {
        professionalInvite = fragmentInvite;
        history.replaceState(null, '', window.location.pathname);
        elements.introTitle.textContent = 'Professional road-surface consistency study';
        elements.experience.value = 'road_weather';
    }
    try {
        config = await request('/api/road-study/config');
        elements.consentText.textContent = config.participantNotice.consentText;
        elements.retentionText.textContent = config.participantNotice.retentionText;
        elements.attributionText.textContent = config.participantNotice.attributionText;
        renderRubric();
        try {
            renderSession(await request('/api/road-study/session'));
        } catch (error) {
            if (error.status !== 401) throw error;
            show('intro');
        }
    } catch (error) {
        showError(error.message);
    }
}

async function startStudy() {
    elements.start.disabled = true;
    try {
        const cohort = professionalInvite ? 'professional' : 'public';
        const payload = await request('/api/road-study/session', {
            method: 'POST',
            body: JSON.stringify({
                cohort,
                inviteCode: professionalInvite,
                experience: elements.experience.value,
                consent: elements.consent.checked
            })
        });
        professionalInvite = '';
        renderSession(payload);
    } catch (error) {
        showError(error.message);
    } finally {
        elements.start.disabled = !elements.consent.checked;
    }
}

async function submitVote() {
    if (!imageReady || !selected || !currentSession?.assignment) return;
    elements.submit.disabled = true;
    try {
        const payload = await request('/api/road-study/vote', {
            method: 'POST',
            body: JSON.stringify({
                assignmentId: currentSession.assignment.assignmentId,
                labelClass: selected.labelClass || null,
                unableReason: selected.unableReason || null
            })
        });
        renderSession({
            ...currentSession,
            completed: payload.completed,
            continuationAvailable: payload.continuationAvailable,
            progress: payload.progress,
            assignment: payload.assignment
        });
    } catch (error) {
        showError(error.message);
    }
}

async function continueStudy() {
    elements.continueStudy.disabled = true;
    try {
        const payload = await request('/api/road-study/continue', {
            method: 'POST',
            body: JSON.stringify({})
        });
        renderSession({
            ...currentSession,
            completed: false,
            continuationAvailable: payload.continuationAvailable,
            progress: payload.progress,
            assignment: payload.assignment
        });
    } catch (error) {
        showError(error.message);
    } finally {
        elements.continueStudy.disabled = false;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    for (const name of ['loading', 'intro', 'review', 'complete', 'error']) {
        elements[name] = document.getElementById(`study-${name}`);
    }
    elements.rubric = document.getElementById('rubric');
    elements.classButtons = document.getElementById('class-buttons');
    elements.introTitle = document.getElementById('intro-title');
    elements.experience = document.getElementById('experience');
    elements.consent = document.getElementById('consent');
    elements.start = document.getElementById('start-study');
    elements.progressLabel = document.getElementById('progress-label');
    elements.progress = document.getElementById('study-progress');
    elements.image = document.getElementById('study-image');
    elements.selectionSummary = document.getElementById('selection-summary');
    elements.submit = document.getElementById('submit-vote');
    elements.errorMessage = document.getElementById('error-message');
    elements.continueStudy = document.getElementById('continue-study');
    elements.chooseUnable = document.getElementById('choose-unable');
    elements.unableReason = document.getElementById('unable-reason');
    elements.consentText = document.getElementById('consent-text');
    elements.retentionText = document.getElementById('retention-text');
    elements.attributionText = document.getElementById('attribution-text');

    elements.consent.addEventListener('change', () => {
        elements.start.disabled = !elements.consent.checked;
    });
    elements.start.addEventListener('click', startStudy);
    elements.submit.addEventListener('click', submitVote);
    elements.continueStudy.addEventListener('click', continueStudy);
    elements.image.addEventListener('load', () => {
        imageReady = true;
        elements.image.hidden = false;
        document.querySelectorAll('.class-choice').forEach(button => {
            button.disabled = false;
        });
        elements.chooseUnable.disabled = false;
        elements.unableReason.disabled = false;
        elements.selectionSummary.textContent = 'Select one answer to continue.';
    });
    elements.image.addEventListener('error', () => {
        imageReady = false;
        showError('This assigned image could not be loaded. Please try again.');
    });
    elements.chooseUnable.addEventListener('click', () => {
        choose({
            unableReason: elements.unableReason.value,
            title: elements.unableReason.options[elements.unableReason.selectedIndex].text
        });
    });
    document.getElementById('retry-study').addEventListener('click', initialize);
    initialize();
});
