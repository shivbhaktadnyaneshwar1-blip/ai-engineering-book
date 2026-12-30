/**
 * Optional Google sign-in UI (Worker handles /auth/*). Book pages stay public for AdSense.
 * @returns {import('@astrojs/starlight/types').HeadConfig[]}
 */
export function authHead() {
	const enabled =
		process.env.PUBLIC_AUTH_UI === '1' ||
		process.env.PUBLIC_AUTH_UI === 'true' ||
		process.env.PUBLIC_AUTH_UI?.trim() === 'yes';

	if (!enabled) return [];

	return [
		{
			tag: 'script',
			attrs: { src: '/auth-ui.js', defer: true },
		},
	];
}