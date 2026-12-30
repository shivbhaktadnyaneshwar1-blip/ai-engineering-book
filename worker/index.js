import { handleGoogleAuth } from './google-auth.js';

const CANONICAL_HOST = 'learnaiwithdanny.in';

export default {
	async fetch(request, env) {
		const url = new URL(request.url);

		if (url.hostname.endsWith('.workers.dev')) {
			url.hostname = CANONICAL_HOST;
			url.protocol = 'https:';
			return Response.redirect(url.toString(), 301);
		}

		const authResponse = await handleGoogleAuth(request, env);
		if (authResponse) return authResponse;

		return env.ASSETS.fetch(request);
	},
};