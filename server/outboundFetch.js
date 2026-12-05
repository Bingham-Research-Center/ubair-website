/**
 * Requests to services outside this box (UDOT, Open-Meteo).
 *
 * A bare node-fetch call has two faults here. It never gives up: node-fetch 3 ignores a
 * `timeout` option, so a connection that is accepted and never answered waits for ever, and
 * every caller waits with it. And a network error names the whole URL, so the message from a
 * UDOT request carries the API key into the log and into any response that passes it on.
 * These give up after a time limit, and no error they throw holds a query string.
 */
import fetch from 'node-fetch';

export const OUTBOUND_TIMEOUT_MS = 10 * 1000;

/** The same text with the query string cut from any URL in it. */
export function withoutQuery(text) {
    return String(text).replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1');
}

async function request(url, options, timeoutMs, read) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        if (!response.ok) throw new Error(`${url} answered ${response.status}`);
        return await read(response);
    } catch (error) {
        if (error?.name === 'AbortError') {
            throw new Error(`No answer from ${withoutQuery(url)} within ${timeoutMs / 1000} s`);
        }
        // A new error, not a `cause`: the log prints a cause in full, URL and all.
        throw Object.assign(new Error(withoutQuery(error?.message ?? error)), { code: error?.code });
    } finally {
        clearTimeout(timer);
    }
}

/** The parsed JSON body. Throws on a network error, a timeout, or an answer that is not 2xx. */
export function fetchJson(url, options = {}, timeoutMs = OUTBOUND_TIMEOUT_MS) {
    return request(url, options, timeoutMs, (response) => response.json());
}

/** The body as bytes with its content type. Throws as `fetchJson` does. */
export function fetchBytes(url, options = {}, timeoutMs = OUTBOUND_TIMEOUT_MS) {
    return request(url, options, timeoutMs, async (response) => ({
        buffer: await response.buffer(),
        contentType: response.headers.get('content-type'),
    }));
}
