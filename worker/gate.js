const PUBLIC_FILE =
	/\.(css|js|mjs|map|woff2?|ttf|otf|eot|png|jpe?g|gif|webp|svg|ico|txt|xml|json|webmanifest)$/i;

/**
 * @param {string} pathname
 */
export function isPublicAssetPath(pathname) {
	if (pathname.startsWith('/_astro/')) return true;
	if (pathname.startsWith('/pagefind/')) return true;
	if (pathname === '/ads.txt' || pathname === '/robots.txt') return true;
	if (pathname.startsWith('/sitemap')) return true;
	if (pathname === '/auth-ui.js') return true;
	if (PUBLIC_FILE.test(pathname)) return true;
	return false;
}

/**
 * HTML book pages — gated for humans when OAuth + AUTH_GATE are on.
 * @param {Request} request
 * @param {URL} url
 */
export function isHtmlDocumentRequest(request, url) {
	if (request.method !== 'GET' && request.method !== 'HEAD') return false;
	const path = url.pathname;
	if (path.startsWith('/auth/')) return false;
	if (isPublicAssetPath(path)) return false;

	const accept = request.headers.get('Accept') || '';
	if (accept.includes('text/html')) return true;

	const last = path.split('/').pop() || '';
	if (!last || !last.includes('.')) return true;
	return last.endsWith('.html');
}