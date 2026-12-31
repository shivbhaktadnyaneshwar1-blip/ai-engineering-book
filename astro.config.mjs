// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import site from './site.config.json';
import { discoverBookParts } from './scripts/lib/book-parts.mjs';
import { adsenseHead } from './scripts/lib/adsense-head.mjs';
import { authHead } from './scripts/lib/auth-head.mjs';

const { owner, repo } = site.github;
const repoSlug = repo;
const githubPagesBase = `/${repoSlug}/`;
/** Set only on GitHub Actions. Hostinger/custom domain: leave unset (base `/`). */
const isGithubPages = process.env.ASTRO_BASE_PATH === 'github-pages';

/** Canonical / sitemap / og:url — override with PUBLIC_SITE_URL (no trailing slash). */
const siteOrigin = (
	process.env.PUBLIC_SITE_URL ||
	site.siteUrl ||
	`https://${owner}.github.io${isGithubPages ? githubPagesBase.slice(0, -1) : ''}`
).replace(/\/$/, '');

const bookPartSidebarItems = discoverBookParts().map((part) => ({
	label: part.title,
	slug: part.slug,
}));

/** Public site links only — no repo link in the header (deploy still uses Git on Cloudflare). */
/** @type {import('@astrojs/starlight/types').StarlightConfig['social']} */
const social = site.author?.linkedin
	? [
			{
				icon: 'linkedin',
				label: 'LinkedIn',
				href: site.author.linkedin,
			},
		]
	: [];

// https://astro.build/config
export default defineConfig({
	site: siteOrigin,
	base: isGithubPages ? githubPagesBase : '/',
	integrations: [
		starlight({
			title: site.title,
			description: site.description,
			head: [...adsenseHead(site), ...authHead(site)],
			lastUpdated: false,
			social,
			customCss: ['./src/styles/custom.css'],
			components: {
				Footer: './src/components/Footer.astro',
			},
			sidebar: [
				{ label: 'Start here', slug: 'index' },
				{
					label: 'Site',
					items: [
						{ label: 'About', slug: 'about' },
						{ label: 'Contact', slug: 'contact' },
						{ label: 'Privacy', slug: 'privacy' },
					],
				},
				...(bookPartSidebarItems.length
					? [{ label: 'Book', items: bookPartSidebarItems }]
					: []),
			],
		}),
	],
});