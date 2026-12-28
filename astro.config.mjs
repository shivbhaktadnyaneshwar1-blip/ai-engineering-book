// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import site from './site.config.json';
import { discoverBookParts } from './scripts/lib/book-parts.mjs';
import { adsenseHead } from './scripts/lib/adsense-head.mjs';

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

// https://astro.build/config
export default defineConfig({
	site: siteOrigin,
	base: isGithubPages ? githubPagesBase : '/',
	integrations: [
		starlight({
			title: site.title,
			description: site.description,
			head: [...adsenseHead(site)],
			lastUpdated: false,
			social: [
				{
					icon: 'github',
					label: 'GitHub',
					href: `https://github.com/${owner}/${repo}`,
				},
			],
			customCss: ['./src/styles/custom.css'],
			sidebar: [
				{ label: 'Start here', slug: 'index' },
				...(bookPartSidebarItems.length
					? [{ label: 'Book', items: bookPartSidebarItems }]
					: []),
			],
		}),
	],
});