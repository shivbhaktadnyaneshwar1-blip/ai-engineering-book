/**
 * Optional Google AdSense Auto Ads — single script in <head> when client ID is set.
 * @param {{ clientId?: string }} siteConfig
 * @returns {import('@astrojs/starlight/types').HeadConfig[]}
 */
export function adsenseHead(siteConfig = {}) {
	const client = (
		process.env.PUBLIC_ADSENSE_CLIENT?.trim() ||
		siteConfig.adsense?.clientId?.trim() ||
		''
	);

	if (!/^ca-pub-\d+$/i.test(client)) return [];

	return [
		{
			tag: 'script',
			attrs: {
				async: true,
				src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`,
				crossorigin: 'anonymous',
			},
		},
	];
}