// The v2 launch sash across the top-right corner of every page that has the sidebar.
// It is a temporary decoration. To retire it, delete this file, css/launch-banner.css and
// its @import in main.css, the call in loadSidebar.js, and launchBanner.test.js.

export const LAUNCH_BANNER_HEADLINE = 'Version 2!';
export const LAUNCH_BANNER_DETAIL = 'Newly launched Dec 2026';

// Adds the sash to the page once and returns it; a second call returns null. The words are
// set as text. The stylesheet places it, lets clicks pass through it, and hides it on small
// screens.
export function addLaunchBanner(doc = document) {
    if (!doc.body || doc.querySelector('.launch-banner')) return null;

    const banner = doc.createElement('aside');
    banner.className = 'launch-banner';
    banner.setAttribute('aria-label', 'Site news');

    const sash = doc.createElement('p');
    sash.className = 'launch-banner-sash';

    const headline = doc.createElement('strong');
    headline.className = 'launch-banner-headline';
    headline.textContent = LAUNCH_BANNER_HEADLINE;

    const detail = doc.createElement('span');
    detail.className = 'launch-banner-detail';
    detail.textContent = LAUNCH_BANNER_DETAIL;

    sash.append(headline, detail);
    banner.append(sash);
    doc.body.append(banner);
    return banner;
}
