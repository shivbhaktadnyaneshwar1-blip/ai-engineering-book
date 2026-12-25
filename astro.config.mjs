// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import site from './site.config.json';
import { discoverBookParts } from './scripts/lib/book-parts.mjs';

const { owner, repo } = site.github;
const repoSlug = repo;
const githubPagesBase = `/${repoSlug}/`;
/** Set only on GitHub Actions. Hostinger/custom domain: leave unset (base `/`). */
const isGithubPages = process.env.ASTRO_BASE_PATH === 'github-pages';

const bookPartSidebarItems = discoverBookParts().map((part) => ({
	label: part.title,
	slug: part.slug,
}));

// https://astro.build/config
export default defineConfig({
	site: `https://${owner}.github.io`,
	base: isGithubPages ? githubPagesBase : '/',
	integrations: [
		starlight({
			title: site.title,
			description: site.description,
			editLink: {
				baseUrl: `https://github.com/${owner}/${repo}/edit/main/`,
			},
			lastUpdated: true,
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
				{
					label: 'Publishing',
					items: [{ autogenerate: { directory: 'meta' } }],
				},
			],
		}),
	],
});