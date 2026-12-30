/** Substrings in User-Agent for crawlers we allow without Google sign-in (SEO / AdSense). */
const BOT_MARKERS = [
	'googlebot',
	'google-inspectiontool',
	'google-extended',
	'googleother',
	'adsbot-google',
	'mediapartners-google',
	'google-display-ads-bot',
	'storebot-google',
	'bingbot',
	'slurp',
	'duckduckbot',
	'baiduspider',
	'yandexbot',
	'applebot',
	'facebookexternalhit',
	'twitterbot',
	'linkedinbot',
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