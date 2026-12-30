/**
 * Optional Google sign-in UI (Worker handles /auth/*). Book pages stay public for AdSense.
 * @param {{ auth?: { ui?: boolean } }} [siteConfig]
 * @returns {import('@astrojs/starlight/types').HeadConfig[]}
 */
export function authHead(siteConfig = {}) {
	const envFlag = process.env.PUBLIC_AUTH_UI?.trim().toLowerCase();
	if (envFlag === '0' || envFlag === 'false' || envFlag === 'no') return [];

	const enabled =
		envFlag === '1' ||
		envFlag === 'true' ||
		envFlag === 'yes' ||
		siteConfig.auth?.ui === true;

	if (!enabled) return [];

	return [
		{
			tag: 'script',
			attrs: { src: '/auth-ui.js', defer: true },
		},
	];
}