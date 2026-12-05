// Run something once, the first time an element comes within a short scroll of the viewport.
//
// The weather page loads its heavy parts this way: the map's 1.5 MB model run, and the GEFS
// charts. An element that is hidden (a section of another view) is never near, so nothing is
// fetched for a view the reader has not opened.

export function whenNear(element, start) {
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
        start();
        return;
    }
    const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            start();
        }
    }, { rootMargin: '200px 0px' });
    observer.observe(element);
}
