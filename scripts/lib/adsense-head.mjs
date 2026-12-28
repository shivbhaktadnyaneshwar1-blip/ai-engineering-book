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

	const head = [
		{
			tag: 'meta',
			attrs: { name: 'google-adsense-account', content: client },
		},
		{
			tag: 'script',
			attrs: {
				async: true,
				src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`,
				crossorigin: 'anonymous',
			},
		},
	];

	const siteVerification = (
		process.env.PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() ||
		siteConfig.adsense?.siteVerification?.trim() ||
		''
	);
	if (siteVerification) {
		head.push({
			tag: 'meta',
			attrs: { name: 'google-site-verification', content: siteVerification },
		});
	}

	return head;
}