/**
 * User-Agent substrings that skip the human login gate (HTML served without Google OAuth).
 * Includes Google AdSense / Search crawlers and common AI/search bots (UA may be spoofed).
 */
const BOT_MARKERS = [
	// Google Search + AdSense (required for ads / indexing)
	'googlebot',
	'google-inspectiontool',
	'google-extended',
	'googleother',
	'adsbot-google',
	'mediapartners-google',
	'google-display-ads-bot',
	'storebot-google',
	// Other search / preview
	'bingbot',
	'slurp',
	'duckduckbot',
	'baiduspider',
	'yandexbot',
	'applebot',
	'facebookexternalhit',
	'facebookbot',
	'twitterbot',
	'linkedinbot',
	// AI / LLM crawlers (optional indexing; same bypass as SEO bots)
	'gptbot',
	'chatgpt-user',
	'oai-searchbot',
	'claudebot',
	'claude-web',
	'anthropic-ai',
	'bytespider',
	'ccbot',
	'cohere-ai',
	'perplexitybot',
	'amazonbot',
	'meta-externalagent',
	'diffbot',
	'youbot',
	'omgili',
];

/**
 * @param {Request} request
 * @returns {boolean}
 */
export function isLikelyBot(request) {
	if (request.headers.get('CF-Verified-Bot') === 'true') return true;
	const ua = (request.headers.get('User-Agent') || '').toLowerCase();
	if (!ua) return false;
	return BOT_MARKERS.some((m) => ua.includes(m));
}