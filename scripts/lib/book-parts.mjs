import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function defaultDocsRoot() {
	return join(process.cwd(), 'src/content/docs');
}

/**
 * Minimal frontmatter read (title + description) — no extra YAML deps.
 */
export function parseFrontmatter(filePath) {
	const raw = readFileSync(filePath, 'utf8');
	if (!raw.startsWith('---\n')) return {};
	const end = raw.indexOf('\n---\n', 4);
	if (end === -1) return {};
	const block = raw.slice(4, end);
	const stripQuotes = (s) => s?.replace(/^["']|["']$/g, '').trim();
	const title = stripQuotes(block.match(/^title:\s*(.+)$/m)?.[1]);
	const description = stripQuotes(block.match(/^description:\s*(.+)$/m)?.[1]);
	return { title, description };
}

/**
 * Finds `part-0`, `part-1`, … folders and each `.md` page inside.
 * Sidebar + home cards use this — add `part-2/my-chapter.md` only, no config edit.
 */
export function discoverBookParts(docsDir = defaultDocsRoot()) {
	/** @type {Array<{ partNum: number, slug: string, title: string, description?: string }>} */
	const parts = [];

	for (const entry of readdirSync(docsDir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const match = /^part-(\d+)$/.exec(entry.name);
		if (!match) continue;
		const partNum = Number(match[1], 10);
		const dirPath = join(docsDir, entry.name);
		const mdFiles = readdirSync(dirPath)
			.filter((f) => f.endsWith('.md'))
			.sort();

		for (const file of mdFiles) {
			const filePath = join(dirPath, file);
			const fm = parseFrontmatter(filePath);
			const slug = `${entry.name}/${file.replace(/\.md$/, '')}`;
			parts.push({
				partNum,
				slug,
				title: fm.title ?? slug,
				description: fm.description,
			});
		}
	}

	return parts.sort((a, b) => a.partNum - b.partNum || a.slug.localeCompare(b.slug));
}

export function latestBookPart(docsDir = defaultDocsRoot()) {
	const parts = discoverBookParts(docsDir);
	return parts.at(-1) ?? null;
}