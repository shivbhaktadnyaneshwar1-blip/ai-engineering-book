// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import site from './site.config.json';

const { owner, repo } = site.github;
const repoSlug = repo;
const githubPagesBase = `/${repoSlug}/`;
const isGithubPages = process.env.ASTRO_BASE_PATH === 'github-pages';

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
				{
					label: 'Part 0 — Foundations',
					items: [{ label: 'Full part', slug: 'part-0/foundations' }],
				},
				{
					label: 'Publishing',
					items: [
						{ label: 'Roadmap', slug: 'meta/roadmap' },
						{ label: 'Version history', slug: 'meta/version-history' },
						{ label: 'How this site works', slug: 'meta/how-publishing-works' },
					],
				},
			],
		}),
	],
});