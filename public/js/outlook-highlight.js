/**
 * Shared outlook risk/confidence highlighting: wraps "LOW RISK", "HIGH CONFIDENCE" and the
 * like in a span that names a class and nothing else.
 *
 * A module, imported by the homepage, by /forecast_outlooks and by the outlook email
 * (server/outlookEmailRender.js), so all three mark the same words. The pages colour the
 * classes in outlooks.css; the email swaps each class for the same tokens' colours inline.
 */
export function highlightRiskWords(html) {
    return html
        // Risk level pills (order matters: specific phrases before standalone words)
        .replace(/\bNO RISK\b/gi, '<span class="risk-indicator risk-no">NO RISK</span>')
        .replace(/\bLOW RISK\b/gi, '<span class="risk-indicator risk-low">LOW RISK</span>')
        .replace(/\bSOME RISK\b/gi, '<span class="risk-indicator risk-some">SOME RISK</span>')
        .replace(/\b(MODERATE|MEDIUM) RISK\b/gi, '<span class="risk-indicator risk-moderate">MODERATE RISK</span>')
        .replace(/\bHIGH RISK\b/gi, '<span class="risk-indicator risk-high">HIGH RISK</span>')

        // Standalone risk levels after colon (e.g., "ELEVATED OZONE: **NO**")
        .replace(/(?<=[:]\s*)<strong>(NO|NONE)<\/strong>/gi, '<span class="risk-indicator risk-no">$1</span>')
        .replace(/(?<=[:]\s*)<strong>LOW<\/strong>/gi, '<span class="risk-indicator risk-low">LOW</span>')
        .replace(/(?<=[:]\s*)<strong>(MODERATE|MEDIUM)<\/strong>/gi, '<span class="risk-indicator risk-moderate">$1</span>')
        .replace(/(?<=[:]\s*)<strong>HIGH<\/strong>/gi, '<span class="risk-indicator risk-high">HIGH</span>')

        // Standalone bold risk words without colon prefix
        .replace(/<strong>(NO|NONE)<\/strong>(?!\s*RISK)/gi, '<span class="risk-indicator risk-no">$1</span>')
        .replace(/<strong>LOW<\/strong>(?!\s*RISK)/gi, '<span class="risk-indicator risk-low">LOW</span>')
        .replace(/<strong>(MODERATE|MEDIUM)<\/strong>(?!\s*RISK)/gi, '<span class="risk-indicator risk-moderate">$1</span>')
        .replace(/<strong>HIGH<\/strong>(?!\s*RISK)/gi, '<span class="risk-indicator risk-high">HIGH</span>')

        // Confidence indicators (semantic: HIGH=good/green, LOW=bad/red). The colours are the
        // status tokens, set in outlooks.css.
        .replace(/\b(HIGH|MODERATE|MEDIUM|LOW) CONFIDENCE\b/gi, (match, level) => {
            const word = level.toUpperCase();
            const name = word === 'HIGH' ? 'high' : word === 'LOW' ? 'low' : 'medium';
            return `<span class="outlook-confidence outlook-confidence-${name}">${match.toUpperCase()}</span>`;
        });
}
