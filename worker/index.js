import { handleGoogleAuth, authConfig, readSession, isAuthGateEnabled } from './google-auth.js';
import { isLikelyBot } from './bot.js';
import { isHtmlDocumentRequest, isPublicPolicyPage } from './gate.js';

const CANONICAL_HOST = 'learnaiwithdanny.in';

/**
 * Humans without a session → Google login. Crawlers (Googlebot, AdsBot, …) skip the gate.
 * @returns {Response | null}
 */
async function redirectToLoginIfNeeded(request, env, url) {
	const config = authConfig(env, url);
	if (!isAuthGateEnabled(env, config)) return null;
	if (!isHtmlDocumentRequest(request, url)) return null;
	if (isPublicPolicyPage(url.pathname)) return null;
	if (isLikelyBot(request)) return null;

	const user = await readSession(request, config);
	if (user) return null;

	const returnTo = url.pathname + url.search + url.hash;
	const login = new URL('/auth/login', url.origin);
	login.searchParams.set('returnTo', returnTo);
	return Response.redirect(login.toString(), 302);
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url);

		if (url.hostname === `www.${CANONICAL_HOST}`) {
			url.hostname = CANONICAL_HOST;
			url.protocol = 'https:';
			return Response.redirect(url.toString(), 301);
		}

		if (url.hostname.endsWith('.workers.dev')) {
			url.hostname = CANONICAL_HOST;
			url.protocol = 'https:';
			return Response.redirect(url.toString(), 301);
		}

		const authResponse = await handleGoogleAuth(request, env);
		if (authResponse) return authResponse;

		const gateResponse = await redirectToLoginIfNeeded(request, env, url);
		if (gateResponse) return gateResponse;

		return env.ASSETS.fetch(request);
	},
};